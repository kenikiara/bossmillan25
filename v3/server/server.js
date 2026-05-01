require('dotenv').config();
const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { Server } = require('socket.io');
const cors = require('cors');
const DerivClient = require('./utils/derivClient');
const { AnalysisEngine, extractLastDigit } = require('./utils/analysisEngine');
const AutoTrader = require('./utils/autoTrader');
const { archiveTick } = require('./utils/tickArchive');
const calibration = require('./utils/calibration');
const catalog = require('./utils/contractCatalog');
const derivApp = require('./utils/derivApp');
const copyStore = require('./utils/copyStore');
const { getBuffer: getCandleBuffer } = require('./utils/candleBuffer');
const { MultiplierEngine } = require('./utils/multiplierEngine');
const { AccumulatorEngine } = require('./utils/accumulatorEngine');

const multEngine = new MultiplierEngine();
const accumEngine = new AccumulatorEngine();
const CANDLE_GRANULARITY = 60; // 1-minute candles for multiplier signals
const HISTORY_BARS = 200;       // warm-up depth

// Load calibration map at startup (no-op if file doesn't exist yet)
calibration.loadFromFile();

const app = express();
const httpServer = http.createServer(app);
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:3000';

const io = new Server(httpServer, {
  cors: { origin: CLIENT_URL, methods: ['GET', 'POST', 'DELETE'] },
});

app.use(cors({ origin: CLIENT_URL }));
app.use(express.json());

// Prefer the registered app_id from server/data/app.json if it exists, else
// the env var, else Deriv's public dev id 1089.
const persistedApp = derivApp.loadAppConfig();
let currentAppId = persistedApp?.app_id
  ? String(persistedApp.app_id)
  : (process.env.DERIV_APP_ID && process.env.DERIV_APP_ID.trim()) || '1089';
let deriv = new DerivClient(currentAppId);
const engine = new AnalysisEngine();
const watchedSymbols = new Set();

const autoTrader = new AutoTrader(deriv);
autoTrader.onUpdate = (event) => {
  io.emit('botEvent', { ...event, mode: autoTrader.mode });
};
autoTrader._engineRef = engine;

// ─── REST ──────────────────────────────────────────────────────────────────────

app.get('/health', (_req, res) => {
  const appCfg = derivApp.loadAppConfig();
  const tokens = derivApp.loadTokens();
  res.json({
    ok: true,
    appId: currentAppId,
    appRegistered: !!appCfg,
    appName: appCfg?.name ?? null,
    markupPct: appCfg?.markup_percentage ?? 0,
    derivConnected: deriv.connected, derivAuthorized: deriv.authorized,
    account: deriv.accountInfo,
    accounts: derivApp.publicAccounts(tokens.accounts),
    activeLoginid: tokens.activeLoginid,
    watchedSymbols: [...watchedSymbols],
    botRunning: autoTrader.running,
  });
});

app.post('/api/app-id', (req, res) => {
  const { appId } = req.body;
  if (!appId || isNaN(Number(appId))) return res.status(400).json({ error: 'Valid numeric App ID required' });
  currentAppId = String(appId);
  autoTrader.stop();
  deriv.disconnect();
  deriv = new DerivClient(currentAppId);
  autoTrader.deriv = deriv;
  watchedSymbols.clear();
  io.emit('derivStatus', { authorized: false, account: null });
  res.json({ ok: true, appId: currentAppId });
});

app.post('/api/connect', async (req, res) => {
  const { token } = req.body;
  if (!token) return res.status(400).json({ error: 'token required' });
  try {
    if (!deriv.connected) await deriv.connect();
    const result = await deriv.authorize(token);
    io.emit('derivStatus', { authorized: true, account: result.authorize });
    // Load the symbol catalog in the background — pip sizes, contract types,
    // multipliers, growth rates. Failure is non-fatal (fallback table is used).
    catalog.loadActiveSymbols(deriv).catch(err =>
      console.error('[Catalog] background load failed:', err.message)
    );
    res.json({ ok: true, account: result.authorize });
  } catch (err) {
    res.status(401).json({ error: err.message });
  }
});

app.post('/api/disconnect', (_req, res) => {
  autoTrader.stop();
  deriv.disconnect();
  watchedSymbols.clear();
  io.emit('derivStatus', { authorized: false, account: null });
  res.json({ ok: true });
});

// ─── OAuth ─────────────────────────────────────────────────────────────────────

// Returns the URL the client should redirect the user to. The Deriv OAuth
// dialog will then redirect back to the app's configured redirect_uri with
// token1/acct1/cur1 (and additional accounts as token2/acct2/cur2, etc.).
app.get('/api/oauth/login-url', (_req, res) => {
  const cfg = derivApp.loadAppConfig();
  if (!cfg) return res.status(503).json({ error: 'App not registered. Run `npm run register-app` on the server.' });
  const url = `https://oauth.deriv.com/oauth2/authorize?app_id=${cfg.app_id}`;
  res.json({ url, appId: cfg.app_id });
});

// Called by the client OAuth callback page after parsing token{N} from the
// redirect URL. Stores tokens server-side, authorizes the active account
// against the live WebSocket, and emits status.
app.post('/api/oauth/callback', async (req, res) => {
  const accounts = (req.body && Array.isArray(req.body.accounts)) ? req.body.accounts : [];
  const valid = accounts.filter(a => a && a.token && a.loginid);
  if (valid.length === 0) return res.status(400).json({ error: 'No valid accounts in callback payload' });

  const active = valid[0];
  derivApp.saveTokens({ accounts: valid, activeLoginid: active.loginid });

  try {
    if (!deriv.connected) await deriv.connect();
    const result = await deriv.authorize(active.token);
    io.emit('derivStatus', { authorized: true, account: result.authorize });
    catalog.loadActiveSymbols(deriv).catch(err =>
      console.error('[Catalog] background load failed:', err.message)
    );
    console.log(`[OAuth] Authorized ${active.loginid} (${valid.length} account${valid.length === 1 ? '' : 's'} stored)`);
    res.json({ ok: true, account: result.authorize, accounts: derivApp.publicAccounts(valid) });
  } catch (err) {
    res.status(401).json({ error: err.message });
  }
});

// Switch which stored account is active (e.g. real ↔ demo). Re-authorizes the
// WebSocket against the new token.
app.post('/api/oauth/switch', async (req, res) => {
  const { loginid } = req.body || {};
  const store = derivApp.loadTokens();
  const target = (store.accounts || []).find(a => a.loginid === loginid);
  if (!target) return res.status(404).json({ error: 'Account not found in stored tokens' });

  try {
    autoTrader.stop();
    deriv.disconnect();
    deriv = new DerivClient(currentAppId);
    autoTrader.deriv = deriv;
    watchedSymbols.clear();
    await deriv.connect();
    const result = await deriv.authorize(target.token);
    derivApp.saveTokens({ ...store, activeLoginid: loginid });
    io.emit('derivStatus', { authorized: true, account: result.authorize });
    res.json({ ok: true, account: result.authorize });
  } catch (err) {
    res.status(401).json({ error: err.message });
  }
});

// Forget all stored tokens (full logout)
app.post('/api/oauth/logout', (_req, res) => {
  autoTrader.stop();
  deriv.disconnect();
  watchedSymbols.clear();
  derivApp.clearTokens();
  io.emit('derivStatus', { authorized: false, account: null });
  res.json({ ok: true });
});

app.post('/api/watch', (req, res) => {
  const { symbol } = req.body;
  if (!symbol) return res.status(400).json({ error: 'symbol required' });
  if (!deriv.authorized) return res.status(403).json({ error: 'Not connected to Deriv' });

  if (!watchedSymbols.has(symbol)) {
    watchedSymbols.add(symbol);
    let lastTickEmit = 0;

    // Load per-symbol contract metadata (multipliers, growth rates, durations)
    // in the background. Used by the multiplier engine and risk calculator.
    const acctCurrency = deriv.accountInfo?.currency || 'USD';
    catalog.loadContractsFor(deriv, symbol, acctCurrency).catch(() => {});

    // Warm up the candle buffer with HISTORY_BARS recent candles, then stream live.
    (async () => {
      try {
        const hist = await deriv.ticksHistory({
          symbol, style: 'candles', granularity: CANDLE_GRANULARITY, count: HISTORY_BARS,
        });
        const candles = hist.candles || [];
        const cBuf = getCandleBuffer(symbol, CANDLE_GRANULARITY);
        cBuf.pushMany(candles.map(c => ({
          epoch: Number(c.epoch),
          open: Number(c.open), high: Number(c.high),
          low: Number(c.low),   close: Number(c.close),
        })));
        console.log(`[Multiplier] Warmed ${symbol} with ${candles.length} candles`);
      } catch (err) {
        console.error(`[Multiplier] History fetch ${symbol} failed:`, err.message);
      }

      deriv.subscribeCandles(symbol, CANDLE_GRANULARITY, ({ candle }) => {
        const cBuf = getCandleBuffer(symbol, CANDLE_GRANULARITY);
        const prevLastEpoch = cBuf.last?.epoch;
        cBuf.push(candle);

        // Only run the engines when a NEW candle closes (epoch advanced).
        if (prevLastEpoch != null && candle.epoch > prevLastEpoch) {
          const annotate = (sig) => {
            if (calibration.isCalibrated(sig.strategy, sig.symbol)) {
              sig.calibratedWinRate = calibration.calibrate(sig.confidence, sig.strategy, sig.symbol);
            }
            return sig;
          };

          const multSig = multEngine.onCandleClose(symbol, CANDLE_GRANULARITY);
          if (multSig) {
            annotate(multSig);
            io.emit('multiplierSignal', multSig);
            if (autoTrader.running) {
              autoTrader.onMultiplierSignal(multSig).catch(err => console.error('[Bot/Mult] Error:', err.message));
            }
          }

          const accuSig = accumEngine.onCandleClose(symbol, CANDLE_GRANULARITY);
          if (accuSig) {
            annotate(accuSig);
            io.emit('accumulatorSignal', accuSig);
            if (autoTrader.running) {
              autoTrader.onAccumulatorSignal(accuSig).catch(err => console.error('[Bot/Accu] Error:', err.message));
            }
          }
        }
      });
    })();

    deriv.subscribe(symbol, (rawTick) => {
      const now = Date.now();
      const digit = extractLastDigit(rawTick.quote, symbol);
      const { signals, outcomes, lhf } = engine.processTick(symbol, rawTick);
      const buffer = engine.getBuffer(symbol);
      const tickCount = buffer ? buffer.size : 0;

      archiveTick(symbol, rawTick.epoch, rawTick.quote, digit);

      for (const sig of signals) engine.registerOutcome(sig, tickCount);

      if (lhf.length > 0 && autoTrader.running) {
        autoTrader.onLHFSignal(lhf, symbol).catch(err => console.error('[Bot] Error:', err.message));
      }

      if (now - lastTickEmit >= 900) {
        lastTickEmit = now;

        // Annotate signals with calibrated win rate when calibration data exists.
        const annotate = (sigs) => sigs.map(sig => {
          const rawScore = sig.confidence ?? sig.score ?? 0;
          if (!calibration.isCalibrated(sig.strategy, sig.symbol)) return sig;
          return { ...sig, calibratedWinRate: calibration.calibrate(rawScore, sig.strategy, sig.symbol) };
        });

        io.emit('tick', {
          symbol,
          tick: { symbol, quote: rawTick.quote, digit, epoch: rawTick.epoch },
          signals: annotate(signals), outcomes, lhf: annotate(lhf), tickCount,
        });
      }
    });
  }

  res.json({ ok: true, watchedSymbols: [...watchedSymbols] });
});

app.delete('/api/watch', (req, res) => {
  const { symbol } = req.body;
  if (!symbol) return res.status(400).json({ error: 'symbol required' });
  watchedSymbols.delete(symbol);
  deriv.unsubscribe(symbol);
  deriv.unsubscribeCandles(symbol, CANDLE_GRANULARITY);
  res.json({ ok: true, watchedSymbols: [...watchedSymbols] });
});

app.get('/api/symbols/:symbol/digits', (req, res) => {
  const buffer = engine.getBuffer(req.params.symbol);
  if (!buffer) return res.json({ digits: [], tickCount: 0 });
  res.json({ digits: buffer.digits.slice(-200), tickCount: buffer.size });
});

// ─── Manual Trade (Copy Trading) ───────────────────────────────────────────────

app.post('/api/manual-trade', async (req, res) => {
  const { symbol, strategy, digit, barrier, stake, duration } = req.body;
  if (!deriv.authorized) return res.status(403).json({ error: 'Not connected to Deriv' });
  if (!symbol || !strategy) return res.status(400).json({ error: 'symbol and strategy required' });

  try {
    const result = await deriv.placeTrade({
      symbol, strategy, digit, barrier: barrier ?? 4,
      stake: Number(stake) || 1,
      currency: deriv.accountInfo?.currency || 'USD',
      duration: Number(duration) || 1,
    });

    const contractId = result.buy?.contract_id;

    if (contractId) {
      deriv.subscribeContract(contractId, (contract) => {
        if (contract.is_sold) {
          io.emit('manualTradeResult', {
            tradeId: String(contractId),
            symbol, strategy, digit, barrier,
            stake: Number(stake) || 1,
            won: (contract.profit || 0) > 0,
            profit: +(contract.profit || 0).toFixed(2),
            timestamp: Date.now(),
          });
        }
      });
    }

    res.json({ ok: true, contractId, buyPrice: result.buy?.buy_price });
  } catch (err) {
    console.error('[ManualTrade] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Copy Trading ──────────────────────────────────────────────────────────────

// Lookup performance stats for a trader. Anyone with the trader's read-only
// token can call this — no copy relationship required.
app.post('/api/copy/stats', async (req, res) => {
  if (!deriv.authorized) return res.status(403).json({ error: 'Not connected to Deriv' });
  const { traderToken } = req.body || {};
  if (!traderToken) return res.status(400).json({ error: 'traderToken required' });
  try {
    const r = await deriv.copytradingStatistics(traderToken);
    res.json({ ok: true, statistics: r.copytrading_statistics });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// List traders we're copying right now (Deriv's view) plus our local-cached labels.
app.get('/api/copy/list', async (_req, res) => {
  if (!deriv.authorized) return res.status(403).json({ error: 'Not connected to Deriv' });
  try {
    const r = await deriv.copytradingList();
    const localTargets = copyStore.listTargets();
    res.json({
      ok: true,
      traders: r.copytrading_list?.traders ?? [],
      copiers: r.copytrading_list?.copiers ?? [],
      localTargets: localTargets.map(copyStore.publicTarget),
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/copy/start', async (req, res) => {
  if (!deriv.authorized) return res.status(403).json({ error: 'Not connected to Deriv' });
  const { traderToken, label, filters } = req.body || {};
  if (!traderToken) return res.status(400).json({ error: 'traderToken required' });
  try {
    const r = await deriv.copyStart(traderToken, filters || {});
    if (r.copy_start === 1) {
      copyStore.addTarget({ traderToken, label: label || 'Trader', filters: filters || {} });
      res.json({ ok: true });
    } else {
      res.status(400).json({ error: 'Deriv did not confirm copy_start' });
    }
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/copy/stop', async (req, res) => {
  if (!deriv.authorized) return res.status(403).json({ error: 'Not connected to Deriv' });
  const { traderToken } = req.body || {};
  if (!traderToken) return res.status(400).json({ error: 'traderToken required' });

  // Resolve a masked token (e.g. "abcd…wxyz") to a stored full token. If the
  // input doesn't contain the masking ellipsis, treat it as already-full.
  let fullToken = traderToken;
  if (traderToken.includes('…')) {
    const match = copyStore.listTargets().find(t => copyStore.maskToken(t.traderToken) === traderToken);
    if (!match) return res.status(404).json({ error: 'Stored target not found for that mask' });
    fullToken = match.traderToken;
  }

  try {
    await deriv.copyStop(fullToken);
    copyStore.removeTarget(fullToken);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ─── Update Multiplier (trailing stop / lock profit) ──────────────────────────

app.post('/api/multiplier/update', async (req, res) => {
  if (!deriv.authorized) return res.status(403).json({ error: 'Not connected to Deriv' });
  const { contractId, stopLossUsd, takeProfitUsd } = req.body || {};
  if (!contractId) return res.status(400).json({ error: 'contractId required' });
  if (stopLossUsd == null && takeProfitUsd == null) {
    return res.status(400).json({ error: 'Provide stopLossUsd and/or takeProfitUsd' });
  }
  try {
    const result = await deriv.updateMultiplier({ contractId, stopLossUsd, takeProfitUsd });
    res.json({ ok: true, result: result.contract_update });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ─── Manual Multiplier Trade ───────────────────────────────────────────────────

app.post('/api/place-multiplier', async (req, res) => {
  if (!deriv.authorized) return res.status(403).json({ error: 'Not connected to Deriv' });
  const { symbol, direction, stake, multiplier, stopLossPrice, takeProfitPrice } = req.body || {};
  if (!symbol || !direction || !stake) {
    return res.status(400).json({ error: 'symbol, direction (UP|DOWN), stake required' });
  }
  try {
    const result = await deriv.placeMultiplier({
      symbol,
      direction,
      stake: Number(stake),
      multiplier: Number(multiplier) || 100,
      currency: deriv.accountInfo?.currency || 'USD',
      stopLoss: stopLossPrice,
      takeProfit: takeProfitPrice,
    });
    const contractId = result.buy?.contract_id;
    if (contractId) {
      // Stream open contract updates so the client sees live P&L
      deriv.subscribeContract(contractId, (contract) => {
        io.emit('multiplierContractUpdate', {
          contractId,
          currentSpot: contract.current_spot,
          bidPrice: contract.bid_price,
          profit: contract.profit,
          isSold: contract.is_sold,
        });
      });
    }
    res.json({ ok: true, contractId, buyPrice: result.buy?.buy_price });
  } catch (err) {
    console.error('[Multiplier/Manual] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Manual Accumulator Trade ──────────────────────────────────────────────────

app.post('/api/place-accumulator', async (req, res) => {
  if (!deriv.authorized) return res.status(403).json({ error: 'Not connected to Deriv' });
  const { symbol, stake, growthRate, takeProfit } = req.body || {};
  if (!symbol || !stake || growthRate == null) {
    return res.status(400).json({ error: 'symbol, stake, growthRate required' });
  }
  try {
    const result = await deriv.placeAccumulator({
      symbol,
      stake: Number(stake),
      growthRate: Number(growthRate),
      currency: deriv.accountInfo?.currency || 'USD',
      takeProfit,
    });
    const contractId = result.buy?.contract_id;
    if (contractId) {
      deriv.subscribeContract(contractId, (contract) => {
        io.emit('accumulatorContractUpdate', {
          contractId,
          currentSpot:    contract.current_spot,
          highBarrier:    contract.high_barrier,
          lowBarrier:     contract.low_barrier,
          tickCount:      contract.tick_count,
          profit:         contract.profit,
          isSold:         contract.is_sold,
        });
      });
    }
    res.json({ ok: true, contractId, buyPrice: result.buy?.buy_price });
  } catch (err) {
    console.error('[Accumulator/Manual] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Catalog / metadata ────────────────────────────────────────────────────────

app.get('/api/catalog', (_req, res) => {
  res.json({
    loaded: catalog.isLoaded(),
    symbols: catalog.listLoadedSymbols(),
  });
});

app.get('/api/catalog/:symbol', (req, res) => {
  const { symbol } = req.params;
  res.json({
    symbol,
    pipSize: catalog.getPipSize(symbol),
    meta: catalog.getSymbolMeta(symbol),
    contractTypes: [...catalog.getContractTypes(symbol)],
    multipliers: catalog.getMultipliers(symbol),
    growthRates: catalog.getGrowthRates(symbol),
  });
});

// ─── Calibration ───────────────────────────────────────────────────────────────

app.get('/api/calibration', (_req, res) => {
  // Return as a flat array of bins for easy charting.
  // Shape: { strategy, symbol, midConfidence, trueWinRate, count }
  const map = calibration.getMap();
  const bins = [];
  for (const [strategy, bySym] of Object.entries(map)) {
    for (const [symbol, buckets] of Object.entries(bySym)) {
      if (!Array.isArray(buckets)) continue;
      for (const b of buckets) {
        bins.push({
          strategy, symbol,
          rawLow: b.rawLow,
          rawHigh: b.rawHigh,
          midConfidence: (b.rawLow + b.rawHigh) / 2,
          trueWinRate: b.trueWinRate,
          count: b.count ?? 0,
        });
      }
    }
  }
  res.json({
    loaded: bins.length > 0,
    binCount: bins.length,
    bins,
  });
});

// ─── Risk preview ──────────────────────────────────────────────────────────────

const { calculateRisk } = require('./utils/riskCalculator');
const { regimeScore } = require('./utils/regimeDetector');

app.post('/api/risk-preview', (req, res) => {
  const { signal, userLimits } = req.body || {};
  if (!signal || !signal.symbol) {
    return res.status(400).json({ error: 'signal.symbol is required' });
  }

  const bankroll = Number(deriv.accountInfo?.balance) || 0;
  const startingBankroll = autoTrader.session?.startingBankroll || bankroll;
  const todayPnL = autoTrader.session?.pnl || 0;
  const openPositions = (autoTrader.session?.trades || []).filter(t => t.status === 'pending');

  // Calibrate the win rate if we have data; otherwise echo the raw score.
  const rawScore = signal.confidence ?? signal.score ?? 0;
  const calibratedWinRate = calibration.isCalibrated(signal.strategy, signal.symbol)
    ? calibration.calibrate(rawScore, signal.strategy, signal.symbol)
    : rawScore;

  // Pull regime volatility from the live engine, if available.
  const buffer = engine.getBuffer(signal.symbol);
  const regime = buffer ? regimeScore(buffer) : { volRatio: 1.0 };

  const result = calculateRisk({
    bankroll,
    startingBankroll,
    todayPnL,
    openPositions,
    signal: {
      ...signal,
      calibratedWinRate,
      expectedPayout: signal.expectedPayout ?? 0.95,
    },
    recentVolatility: { ratio: regime.volRatio ?? 1.0 },
    userLimits: userLimits || {},
  });

  res.json(result);
});

// ─── Bot ───────────────────────────────────────────────────────────────────────

app.get('/api/bot/status', (_req, res) => res.json(autoTrader.getStatus()));

app.post('/api/bot/start', (req, res) => {
  if (!deriv.authorized) return res.status(403).json({ error: 'Not connected to Deriv' });
  if (watchedSymbols.size === 0) return res.status(400).json({ error: 'Watch at least one symbol first' });

  const config = {
    mode: ['planA', 'planB', 'manual'].includes(req.body.mode) ? req.body.mode : 'manual',
    stake: Number(req.body.stake) || 1,
    maxRuns: Number(req.body.maxRuns) || 10,
    stopLoss: Number(req.body.stopLoss) || 0,
    takeProfit: Number(req.body.takeProfit) || 0,
    minScore: Number(req.body.minScore) || 0.70,
    consecutiveLossLimit: Number(req.body.consecutiveLossLimit) || 3,
    strategies: Array.isArray(req.body.strategies) && req.body.strategies.length > 0
      ? req.body.strategies
      : ['MATCHES', 'DIFFERS', 'OVER', 'UNDER'],
  };

  autoTrader.start(config);
  res.json({ ok: true, status: autoTrader.getStatus() });
});

app.post('/api/bot/stop', (_req, res) => {
  autoTrader.stop();
  res.json({ ok: true, status: autoTrader.getStatus() });
});

// ─── Trade History ─────────────────────────────────────────────────────────────

app.get('/api/trades', (req, res) => {
  const TRADES_DIR = path.join(__dirname, 'data', 'trades');
  if (!fs.existsSync(TRADES_DIR)) return res.json({ trades: [], metrics: null });

  const files = fs.readdirSync(TRADES_DIR)
    .filter(f => f.endsWith('.jsonl'))
    .sort()
    .slice(-90); // up to 90 days

  const trades = [];
  for (const file of files) {
    const lines = fs.readFileSync(path.join(TRADES_DIR, file), 'utf8').split('\n');
    for (const line of lines) {
      if (!line.trim()) continue;
      try { trades.push(JSON.parse(line)); } catch (_) {}
    }
  }

  res.json({ trades, metrics: _computeMetrics(trades) });
});

function _computeMetrics(trades) {
  const settled = trades.filter(t => t.status === 'won' || t.status === 'lost');
  if (settled.length === 0) return null;

  const wins = settled.filter(t => t.status === 'won').length;
  const winRate = wins / settled.length;
  const returns = settled.map(t => t.profit / t.stake); // return per unit staked
  const profits = settled.map(t => t.profit);

  const meanReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
  const stdReturn = Math.sqrt(
    returns.reduce((s, r) => s + Math.pow(r - meanReturn, 2), 0) / Math.max(1, returns.length - 1)
  );
  const sharpe = stdReturn > 0 ? (meanReturn / stdReturn) * Math.sqrt(252) : null;

  const downside = returns.filter(r => r < 0);
  const downsideDev = downside.length > 1
    ? Math.sqrt(downside.reduce((s, r) => s + r * r, 0) / downside.length)
    : null;
  const sortino = downsideDev ? (meanReturn / downsideDev) * Math.sqrt(252) : null;

  // Equity curve for max drawdown
  let equity = 0, peak = 0, maxDD = 0;
  for (const t of settled) {
    equity += t.profit;
    if (equity > peak) peak = equity;
    const dd = peak - equity;
    if (dd > maxDD) maxDD = dd;
  }

  const grossWins  = settled.filter(t => t.status === 'won').reduce((s, t) => s + t.profit, 0);
  const grossLoses = settled.filter(t => t.status === 'lost').reduce((s, t) => s + Math.abs(t.profit), 0);
  const profitFactor = grossLoses > 0 ? +(grossWins / grossLoses).toFixed(3) : null;

  const avgWin  = wins > 0 ? grossWins / wins : 0;
  const avgLoss = grossLoses > 0 ? grossLoses / (settled.length - wins) : 0;
  const expectancy = +(winRate * avgWin - (1 - winRate) * avgLoss).toFixed(4);

  const netPnL = settled.reduce((s, t) => s + t.profit, 0);
  const calmar = maxDD > 0 ? +(netPnL / maxDD).toFixed(3) : null;

  return {
    totalTrades: settled.length,
    winRate: +(winRate * 100).toFixed(2),
    netPnL: +netPnL.toFixed(2),
    sharpe: sharpe !== null ? +sharpe.toFixed(3) : null,
    sortino: sortino !== null ? +sortino.toFixed(3) : null,
    maxDrawdown: +maxDD.toFixed(2),
    calmar,
    profitFactor,
    expectancy,
    avgWin: +avgWin.toFixed(2),
    avgLoss: +avgLoss.toFixed(2),
  };
}

// ─── Socket.io ─────────────────────────────────────────────────────────────────

io.on('connection', (socket) => {
  console.log('[Socket] Client connected:', socket.id);
  socket.emit('derivStatus', { authorized: deriv.authorized, account: deriv.accountInfo });
  socket.emit('watchState', { watchedSymbols: [...watchedSymbols] });
  socket.on('disconnect', () => console.log('[Socket] Disconnected:', socket.id));
});

// ─── Start ─────────────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, async () => {
  console.log(`[Server] BossMillan25 v3 running on http://localhost:${PORT}`);
  console.log(`[Server] Accepting from ${CLIENT_URL}`);
  console.log(`[Server] App: ${persistedApp ? `${persistedApp.name} (id ${persistedApp.app_id}, markup ${persistedApp.markup_percentage}%)` : 'unregistered — using public dev id 1089. Run `npm run register-app` to issue your own.'}`);

  // Auto-restore: if there's a persisted active account, authorize it now so
  // signals start streaming without user interaction after a server restart.
  const tokens = derivApp.loadTokens();
  const active = tokens.accounts?.find(a => a.loginid === tokens.activeLoginid) || tokens.accounts?.[0];
  if (active) {
    try {
      await deriv.connect();
      const result = await deriv.authorize(active.token);
      io.emit('derivStatus', { authorized: true, account: result.authorize });
      catalog.loadActiveSymbols(deriv).catch(() => {});
      console.log(`[Server] Auto-authorized ${active.loginid} from saved tokens`);

      // Restore copy-trading targets — Deriv usually preserves them, but we
      // re-issue copy_start to be safe in case a server restart coincided
      // with a session reset on Deriv's side.
      const targets = copyStore.listTargets();
      for (const t of targets) {
        try {
          await deriv.copyStart(t.traderToken, t.filters || {});
          console.log(`[Server] Restored copy target: ${t.label} (${copyStore.maskToken(t.traderToken)})`);
        } catch (err) {
          console.warn(`[Server] Could not restore copy target ${copyStore.maskToken(t.traderToken)}: ${err.message}`);
        }
      }
    } catch (err) {
      console.error(`[Server] Auto-authorize failed: ${err.message} — token may have expired, user must re-OAuth`);
    }
  }
});
