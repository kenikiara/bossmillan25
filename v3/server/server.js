require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const Anthropic = require('@anthropic-ai/sdk');
const DerivClient = require('./utils/derivClient');
const { AnalysisEngine, extractLastDigit } = require('./utils/analysisEngine');
const AutoTrader = require('./utils/autoTrader');

const app = express();
const httpServer = http.createServer(app);
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:3000';

const io = new Server(httpServer, {
  cors: { origin: CLIENT_URL, methods: ['GET', 'POST', 'DELETE'] },
});

app.use(cors({ origin: CLIENT_URL }));
app.use(express.json());

let currentAppId = (process.env.DERIV_APP_ID && process.env.DERIV_APP_ID.trim()) || '1089';
let deriv = new DerivClient(currentAppId);
const engine = new AnalysisEngine();
const watchedSymbols = new Set();

const autoTrader = new AutoTrader(deriv);
autoTrader.onUpdate = (event) => {
  io.emit('botEvent', event);
};

// ─── Helpers ───────────────────────────────────────────────────────────────────

function getAnthropicKey(reqBody) {
  // Env key takes priority; fall back to key sent by client
  const envKey = process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_API_KEY.trim();
  return envKey || (reqBody && reqBody.apiKey) || null;
}

// ─── REST ──────────────────────────────────────────────────────────────────────

app.get('/health', (_req, res) => res.json({
  ok: true, appId: currentAppId,
  derivConnected: deriv.connected, derivAuthorized: deriv.authorized,
  account: deriv.accountInfo, watchedSymbols: [...watchedSymbols],
  botRunning: autoTrader.running,
  aiConfigured: !!(process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_API_KEY.trim()),
}));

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

// Set AI key at runtime (stores in process.env for this session)
app.post('/api/ai-key', (req, res) => {
  const { key } = req.body;
  if (!key || !key.trim()) return res.status(400).json({ error: 'Key required' });
  process.env.ANTHROPIC_API_KEY = key.trim();
  console.log('[AI] API key set via UI');
  res.json({ ok: true });
});

app.post('/api/connect', async (req, res) => {
  const { token } = req.body;
  if (!token) return res.status(400).json({ error: 'token required' });
  try {
    if (!deriv.connected) await deriv.connect();
    const result = await deriv.authorize(token);
    io.emit('derivStatus', { authorized: true, account: result.authorize });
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

app.post('/api/watch', (req, res) => {
  const { symbol } = req.body;
  if (!symbol) return res.status(400).json({ error: 'symbol required' });
  if (!deriv.authorized) return res.status(403).json({ error: 'Not connected to Deriv' });

  if (!watchedSymbols.has(symbol)) {
    watchedSymbols.add(symbol);
    let lastTickEmit = 0;

    deriv.subscribe(symbol, (rawTick) => {
      const now = Date.now();
      const digit = extractLastDigit(rawTick.quote);
      const { signals, outcomes, lhf } = engine.processTick(symbol, rawTick);
      const buffer = engine.getBuffer(symbol);
      const tickCount = buffer ? buffer.size : 0;

      for (const sig of signals) engine.registerOutcome(sig, tickCount);

      if (lhf.length > 0 && autoTrader.running) {
        autoTrader.onLHFSignal(lhf).catch(err => console.error('[Bot] Error:', err.message));
      }

      if (now - lastTickEmit >= 900) {
        lastTickEmit = now;
        io.emit('tick', {
          symbol,
          tick: { symbol, quote: rawTick.quote, digit, epoch: rawTick.epoch },
          signals, outcomes, lhf, tickCount,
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

// ─── Bot ───────────────────────────────────────────────────────────────────────

app.get('/api/bot/status', (_req, res) => res.json(autoTrader.getStatus()));

app.post('/api/bot/start', (req, res) => {
  if (!deriv.authorized) return res.status(403).json({ error: 'Not connected to Deriv' });
  if (watchedSymbols.size === 0) return res.status(400).json({ error: 'Watch at least one symbol first' });

  const config = {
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

// ─── AI Chat ───────────────────────────────────────────────────────────────────

const AI_SYSTEM = `You are BossMillan AI — an elite Deriv digit market analyst and trading coach. You have deep expertise in Volatility Index synthetic markets and all digit contract types: Matches, Differs, Over/Under.

Your mission: Help traders win consistently and become the "King of Deriv."

Analysis framework:
• MATCHES — streak pressure + frequency deficit signals an overdue digit (expected every ~10 ticks).
• DIFFERS — a digit appearing far above 10% baseline is likely to cool down.
• OVER/UNDER — momentum bias in last 50 ticks. Can persist for 30-100+ ticks.
• Signal score 90%+ = Very High confidence. 80-89% = High. 70-79% = Medium. <70% = Low.

Recommended runs based on signal strength:
• Very High (90%+): 4-5 runs — strong statistical edge
• High (80-89%): 3-4 runs — good entry, manage carefully
• Medium (70-79%): 2-3 runs — reasonable, use small stake
• Low (<70%): 1 run max or skip — wait for better setup

Risk rules:
• Never risk more than 2-3% of account balance per trade
• Stop after 3 consecutive losses — take a break and re-analyze
• Take profit target: 15-20% of session starting balance
• No signal is 100% — even Very High signals win ~70-75% of the time

To become King of Deriv:
1. Only trade High/Very High confidence signals
2. Consistent stake size — never chase losses
3. Track your win rate — aim for 65%+ over 20+ trades
4. Use Over/Under for trend momentum (more consistent than digit matching)
5. Let the scanner find opportunities — don't force trades

For beginners: Provide exact numbered steps. Use plain English. Explain WHY each step matters.
For all users: Always conclude with:
🎯 Recommended runs: X
💰 Suggested stake: X% of balance (max $X)
✅ Confidence: [Low / Medium / High / Very High]`;

app.post('/api/ai-chat', async (req, res) => {
  const { message, context } = req.body;
  if (!message) return res.status(400).json({ error: 'message required' });

  const apiKey = getAnthropicKey(req.body);
  if (!apiKey) {
    return res.status(503).json({
      error: 'AI not configured. Go to Settings → AI Advisor and paste your Anthropic API key.',
    });
  }

  try {
    const anthropic = new Anthropic({ apiKey });
    const userContent = context
      ? `${message}\n\n---\nLive Market Context:\n${JSON.stringify(context, null, 2)}`
      : message;

    const response = await anthropic.messages.create({
      model: 'claude-opus-4-7',
      max_tokens: 1200,
      system: AI_SYSTEM,
      messages: [{ role: 'user', content: userContent }],
    });

    res.json({ reply: response.content[0].text });
  } catch (err) {
    console.error('[AI] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Socket.io ─────────────────────────────────────────────────────────────────

io.on('connection', (socket) => {
  console.log('[Socket] Client connected:', socket.id);
  socket.emit('derivStatus', { authorized: deriv.authorized, account: deriv.accountInfo });
  socket.emit('watchState', { watchedSymbols: [...watchedSymbols] });
  socket.on('disconnect', () => console.log('[Socket] Disconnected:', socket.id));
});

// ─── Start ─────────────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => {
  console.log(`[Server] BossMillan25 v3 running on http://localhost:${PORT}`);
  console.log(`[Server] Accepting from ${CLIENT_URL}`);
  console.log(`[Server] AI: ${process.env.ANTHROPIC_API_KEY ? 'configured ✓' : 'not configured (set via Settings UI)'}`);
});
