#!/usr/bin/env node
// Offline backtester. Replays archived ticks (or candles aggregated from ticks)
// through the analysis engine of the chosen product and produces a JSON report
// with win rates per confidence bin, equity curve, Sharpe, max drawdown, Calmar.
//
// Usage:
//   node backtester.js <symbol> <fromMonth> <toMonth>                      (digit mode, default)
//   node backtester.js <symbol> <fromMonth> <toMonth> --mode multiplier    (multiplier mode)
//   node backtester.js <symbol> <fromMonth> <toMonth> --mode multiplier --granularity 60
//
// Examples:
//   node backtester.js R_10  2025-08 2026-04
//   node backtester.js R_100 2026-01 2026-04 --mode multiplier --granularity 60

const { loadTicks } = require('./tickArchive');
const { AnalysisEngine } = require('./analysisEngine');
const { saveToFile, getMap, loadFromFile } = require('./calibration');
const { CandleBuffer } = require('./candleBuffer');
const { MultiplierEngine, PARAMS: MULT_PARAMS } = require('./multiplierEngine');
const fs = require('fs');
const path = require('path');

const DIGIT_PAYOUT = 0.95;          // Deriv digit contract typical net payout
const IN_SAMPLE_RATIO = 0.70;
const OUTCOME_HORIZON_HOURS = 4;    // multiplier walk-forward cap
const CALIBRATION_BUCKET_MIN = 20;  // need this many samples to publish a bucket

// Make sure we're operating on the latest persisted calibration before merging
loadFromFile();

// ── Public entry points ──────────────────────────────────────────────────────

function backtestDigit(symbol, fromMonth, toMonth) {
  console.log(`[Backtester/digit] Loading ticks: ${symbol} ${fromMonth} → ${toMonth}`);
  const ticks = loadTicks(symbol, fromMonth, toMonth);
  if (ticks.length < 500) {
    return { error: `Not enough ticks (${ticks.length}). Need at least 500.` };
  }
  console.log(`[Backtester/digit] Loaded ${ticks.length} ticks`);

  const splitAt = Math.floor(ticks.length * IN_SAMPLE_RATIO);
  const inSample = ticks.slice(0, splitAt);
  const outSample = ticks.slice(splitAt);
  console.log(`[Backtester/digit] In-sample: ${inSample.length} | Out-of-sample: ${outSample.length}`);

  // Warm up
  const engine = new AnalysisEngine();
  for (const tick of inSample) engine.processTick(symbol, tick);

  // Replay
  const signals = [];
  const pending = [];

  for (let i = 0; i < outSample.length; i++) {
    const tick = outSample[i];
    const { lhf, signals: stableSignals } = engine.processTick(symbol, tick);

    for (const sig of [...stableSignals, ...lhf]) {
      pending.push({ idx: i, signal: sig, resolveAtIndex: i + (sig.recommendedTicks || 1) });
    }

    const stillPending = [];
    for (const p of pending) {
      if (i >= p.resolveAtIndex) {
        const actualDigit = outSample[p.resolveAtIndex]?.digit;
        if (actualDigit === undefined) { stillPending.push(p); continue; }

        const s = p.signal;
        let won = false;
        if      (s.strategy === 'MATCHES') won = actualDigit === s.digit;
        else if (s.strategy === 'DIFFERS') won = actualDigit !== s.digit;
        else if (s.strategy === 'OVER')    won = actualDigit > (s.barrier ?? 4);
        else if (s.strategy === 'UNDER')   won = actualDigit <= (s.barrier ?? 4);

        signals.push({
          strategy: s.strategy,
          confidence: s.confidence ?? s.score ?? 0,
          payout: DIGIT_PAYOUT,
          won,
        });
      } else {
        stillPending.push(p);
      }
    }
    pending.length = 0;
    pending.push(...stillPending);
  }

  console.log(`[Backtester/digit] Collected ${signals.length} signal outcomes`);

  const report = _computeReport({
    mode: 'digit', symbol, signals, fromMonth, toMonth,
    inCount: inSample.length, outCount: outSample.length,
    fallbackPayout: DIGIT_PAYOUT,
  });
  _writeReport(symbol, fromMonth, toMonth, 'digit', report);
  _mergeCalibration(symbol, signals);

  return report;
}

function backtestMultiplier(symbol, fromMonth, toMonth, granularitySec = 60) {
  console.log(`[Backtester/mult] Loading ticks: ${symbol} ${fromMonth} → ${toMonth}`);
  const ticks = loadTicks(symbol, fromMonth, toMonth);
  if (ticks.length < 5000) {
    return { error: `Not enough ticks (${ticks.length}). Multiplier mode needs at least 5,000 ticks (~80 min of standard volatility).` };
  }
  console.log(`[Backtester/mult] Loaded ${ticks.length} ticks`);

  // Aggregate ticks into candles
  const candles = aggregateTicksToCandles(ticks, granularitySec);
  console.log(`[Backtester/mult] Aggregated to ${candles.length} ${granularitySec}s candles`);
  if (candles.length < MULT_PARAMS.minCandles + 30) {
    return { error: `Not enough candles (${candles.length}). Need at least ${MULT_PARAMS.minCandles + 30}.` };
  }

  const splitAt = Math.floor(candles.length * IN_SAMPLE_RATIO);
  const inSampleCandles  = candles.slice(0, splitAt);
  const outSampleCandles = candles.slice(splitAt);
  console.log(`[Backtester/mult] In-sample candles: ${inSampleCandles.length} | Out-of-sample: ${outSampleCandles.length}`);

  // Warm up the engine. The multiplier engine reads from the shared candleBuffer
  // singleton via getBuffer(symbol, granularity) — we feed in-sample candles in
  // before flipping to signal collection on the out-of-sample slice.
  // To avoid global state collisions across multiple backtest runs in one process,
  // we use a backtest-local buffer instance.
  const buffer = new CandleBuffer(1000);
  for (const c of inSampleCandles) buffer.push(c);

  // Inject the local buffer by replacing the engine's lookup. The engine module
  // looks up via the shared registry — we override behavior by writing into it.
  const { getBuffer: getCandleBuffer } = require('./candleBuffer');
  const sharedBuf = getCandleBuffer(symbol, granularitySec);
  // Reset and warm the shared buffer (ok during single-process backtest run)
  sharedBuf.candles.length = 0;
  for (const c of inSampleCandles) sharedBuf.push(c);

  const engine = new MultiplierEngine();
  // Local cooldown reset trick: the engine module-level _lastSignalAt won't
  // affect us here because it tracks ms-since-now, and our backtest runs in
  // a single sweep. But to be safe, override the cooldown for this run.
  engine.params = { ...engine.params, cooldownMs: 0 };

  // Replay out-of-sample
  const tickIndexByEpoch = _buildTickIndex(ticks);
  const signals = [];

  for (const candle of outSampleCandles) {
    sharedBuf.push(candle);
    const sig = engine.onCandleClose(symbol, granularitySec);
    if (!sig) continue;

    const outcome = _resolveMultiplierOutcome(sig, ticks, tickIndexByEpoch, candle.epoch + granularitySec);
    if (!outcome) continue; // inconclusive — skip

    signals.push({
      strategy: sig.strategy,
      confidence: sig.confidence,
      payout: sig.expectedPayout,    // R:R ratio for multipliers
      won: outcome.won,
      ticksToResolve: outcome.ticksToResolve,
      secondsToResolve: outcome.secondsToResolve,
    });
  }

  console.log(`[Backtester/mult] Collected ${signals.length} resolved signal outcomes`);

  const report = _computeReport({
    mode: 'multiplier', symbol, signals, fromMonth, toMonth,
    inCount: inSampleCandles.length, outCount: outSampleCandles.length,
    fallbackPayout: 1.67, // 1.5/2.5 R:R from default engine params
  });
  report.granularitySeconds = granularitySec;
  _writeReport(symbol, fromMonth, toMonth, 'multiplier', report);
  _mergeCalibration(symbol, signals);

  return report;
}

// ── Aggregation: ticks → candles ─────────────────────────────────────────────

function aggregateTicksToCandles(ticks, granularitySec) {
  if (!ticks.length) return [];
  const bucketed = new Map(); // bucketEpoch → { open, high, low, close, count }
  for (const t of ticks) {
    const bucket = Math.floor(t.epoch / granularitySec) * granularitySec;
    const c = bucketed.get(bucket);
    if (!c) {
      bucketed.set(bucket, { epoch: bucket, open: t.quote, high: t.quote, low: t.quote, close: t.quote });
    } else {
      if (t.quote > c.high) c.high = t.quote;
      if (t.quote < c.low)  c.low  = t.quote;
      c.close = t.quote;
    }
  }
  return [...bucketed.values()].sort((a, b) => a.epoch - b.epoch);
}

// Index ticks by epoch for fast walk-forward lookup. Returns a map from epoch
// to the index of the first tick with epoch >= key. Sparse — only the actual
// epochs are stored.
function _buildTickIndex(ticks) {
  // Just return ticks themselves; we'll binary-search on epoch.
  return ticks;
}

// Walk forward through ticks starting at signal time. Hit-test SL and TP each
// tick. Return { won, ticksToResolve, secondsToResolve } or null if neither hit
// within OUTCOME_HORIZON_HOURS.
function _resolveMultiplierOutcome(sig, ticks, tickIndex, signalEpoch) {
  const startIdx = _findFirstTickAt(ticks, signalEpoch);
  if (startIdx < 0) return null;

  const horizonEpoch = signalEpoch + OUTCOME_HORIZON_HOURS * 3600;
  const isUp = sig.strategy === 'MULTUP';
  const sl = sig.stopLossPrice;
  const tp = sig.takeProfitPrice;

  for (let i = startIdx; i < ticks.length; i++) {
    const t = ticks[i];
    if (t.epoch > horizonEpoch) return null;
    const q = t.quote;

    if (isUp) {
      if (q <= sl) return { won: false, ticksToResolve: i - startIdx, secondsToResolve: t.epoch - signalEpoch };
      if (q >= tp) return { won: true,  ticksToResolve: i - startIdx, secondsToResolve: t.epoch - signalEpoch };
    } else {
      if (q >= sl) return { won: false, ticksToResolve: i - startIdx, secondsToResolve: t.epoch - signalEpoch };
      if (q <= tp) return { won: true,  ticksToResolve: i - startIdx, secondsToResolve: t.epoch - signalEpoch };
    }
  }
  return null; // ran out of data without resolving
}

function _findFirstTickAt(ticks, epoch) {
  // Binary search for the first tick with epoch >= target
  let lo = 0, hi = ticks.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (ticks[mid].epoch >= epoch) { ans = mid; hi = mid - 1; }
    else lo = mid + 1;
  }
  return ans;
}

// ── Reporting ────────────────────────────────────────────────────────────────

function _computeReport({ mode, symbol, signals, fromMonth, toMonth, inCount, outCount, fallbackPayout }) {
  const byStrategy = {};
  for (const s of signals) {
    if (!byStrategy[s.strategy]) byStrategy[s.strategy] = [];
    byStrategy[s.strategy].push(s);
  }

  const stratReports = {};
  for (const [strat, sigs] of Object.entries(byStrategy)) {
    stratReports[strat] = _stratReport(sigs, fallbackPayout);
  }

  // Equity curve, fixed $1 stake. Per-signal payout — multiplier signals carry
  // their R:R, digit signals their fixed 0.95.
  const equity = [0];
  let peak = 0, maxDD = 0;
  for (const s of signals) {
    const last = equity[equity.length - 1];
    const delta = s.won ? (s.payout ?? fallbackPayout) : -1;
    const next = +(last + delta).toFixed(4);
    equity.push(next);
    if (next > peak) peak = next;
    const dd = peak - next;
    if (dd > maxDD) maxDD = dd;
  }

  const returns = signals.map(s => s.won ? (s.payout ?? fallbackPayout) : -1);
  const sharpe = _sharpe(returns);
  const finalPnL = equity[equity.length - 1];
  const calmar = maxDD > 0 ? finalPnL / maxDD : null;
  const wins = signals.filter(s => s.won).length;

  return {
    mode,
    symbol,
    period: `${fromMonth} to ${toMonth}`,
    inSampleCount: inCount,
    outSampleCount: outCount,
    totalSignals: signals.length,
    overallWinRate: signals.length > 0 ? +(wins / signals.length * 100).toFixed(2) : null,
    breakEvenWinRate: +(1 / (1 + fallbackPayout) * 100).toFixed(2),
    finalPnL: +finalPnL.toFixed(2),
    maxDrawdown: +maxDD.toFixed(2),
    sharpe: sharpe !== null ? +sharpe.toFixed(3) : null,
    calmar: calmar !== null ? +calmar.toFixed(3) : null,
    byStrategy: stratReports,
    generatedAt: new Date().toISOString(),
  };
}

function _stratReport(sigs, fallbackPayout) {
  const bins = { '60-69': [], '70-79': [], '80-89': [], '90+': [] };
  for (const s of sigs) {
    const pct = s.confidence * 100;
    if      (pct >= 90) bins['90+'].push(s);
    else if (pct >= 80) bins['80-89'].push(s);
    else if (pct >= 70) bins['70-79'].push(s);
    else if (pct >= 60) bins['60-69'].push(s);
  }

  const binReport = {};
  for (const [label, bsigs] of Object.entries(bins)) {
    if (bsigs.length === 0) continue;
    const wins = bsigs.filter(s => s.won).length;
    const winRate = wins / bsigs.length;
    const avgPayout = bsigs.reduce((a, b) => a + (b.payout ?? fallbackPayout), 0) / bsigs.length;
    const ev = winRate * avgPayout - (1 - winRate);
    binReport[label] = {
      count: bsigs.length, wins,
      winRate: +(winRate * 100).toFixed(2),
      expectedValue: +ev.toFixed(4),
    };
  }

  const total = sigs.length;
  const totalWins = sigs.filter(s => s.won).length;
  return {
    total,
    winRate: total > 0 ? +(totalWins / total * 100).toFixed(2) : null,
    byConfidenceBin: binReport,
  };
}

function _sharpe(returns) {
  if (returns.length < 2) return null;
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance = returns.reduce((s, r) => s + Math.pow(r - mean, 2), 0) / returns.length;
  const stdDev = Math.sqrt(variance);
  if (stdDev === 0) return null;
  return (mean / stdDev) * Math.sqrt(50 * 252); // crude annualization
}

function _writeReport(symbol, fromMonth, toMonth, mode, report) {
  const dir = path.join(__dirname, '..', 'data', 'backtests');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${symbol}_${mode}_${fromMonth}_${toMonth}.json`);
  fs.writeFileSync(file, JSON.stringify(report, null, 2));
  console.log(`[Backtester] Report written to ${file}`);
}

// ── Calibration: load existing, MERGE this run's results, save ───────────────

function _mergeCalibration(symbol, signals) {
  if (signals.length < CALIBRATION_BUCKET_MIN) {
    console.log(`[Backtester] Skipping calibration update — only ${signals.length} samples (need ≥${CALIBRATION_BUCKET_MIN}).`);
    return;
  }

  const edges = [0, 0.55, 0.60, 0.65, 0.70, 0.75, 0.80, 0.85, 0.90, 0.95, 1.01];
  const byStrategy = {};
  for (const s of signals) {
    if (!byStrategy[s.strategy]) byStrategy[s.strategy] = [];
    byStrategy[s.strategy].push(s);
  }

  // Start from the persisted map so we preserve other strategies/symbols.
  const existing = JSON.parse(JSON.stringify(getMap() || {}));

  let bucketsWritten = 0;
  for (const [strat, sigs] of Object.entries(byStrategy)) {
    const buckets = [];
    for (let i = 0; i < edges.length - 1; i++) {
      const lo = edges[i], hi = edges[i + 1];
      const bucket = sigs.filter(s => s.confidence >= lo && s.confidence < hi);
      if (bucket.length < CALIBRATION_BUCKET_MIN) continue;
      const winRate = bucket.filter(s => s.won).length / bucket.length;
      buckets.push({
        rawLow: lo, rawHigh: hi,
        trueWinRate: +winRate.toFixed(4),
        count: bucket.length,
      });
      bucketsWritten++;
    }
    if (buckets.length === 0) continue;
    if (!existing[strat]) existing[strat] = {};
    existing[strat][symbol] = buckets; // overwrite this (strategy, symbol) only
  }

  if (bucketsWritten > 0) {
    saveToFile(existing);
    console.log(`[Backtester] Calibration updated: ${bucketsWritten} buckets written for ${symbol}`);
  } else {
    console.log(`[Backtester] No bucket reached ${CALIBRATION_BUCKET_MIN} samples — calibration unchanged.`);
  }
}

// ── CLI ──────────────────────────────────────────────────────────────────────

function _parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const val = (argv[i + 1] && !argv[i + 1].startsWith('--')) ? argv[++i] : 'true';
      flags[key] = val;
    } else {
      positional.push(a);
    }
  }
  return { positional, flags };
}

if (require.main === module) {
  const { positional, flags } = _parseArgs(process.argv);
  const [symbol, fromMonth, toMonth] = positional;
  if (!symbol || !fromMonth || !toMonth) {
    console.error('Usage: node backtester.js <symbol> <fromMonth YYYY-MM> <toMonth YYYY-MM> [--mode digit|multiplier] [--granularity 60]');
    process.exit(1);
  }
  const mode = flags.mode || 'digit';
  const granularity = Number(flags.granularity) || 60;

  const report = mode === 'multiplier'
    ? backtestMultiplier(symbol, fromMonth, toMonth, granularity)
    : backtestDigit(symbol, fromMonth, toMonth);

  if (report.error) {
    console.error('[Backtester] Error:', report.error);
    process.exit(1);
  }
  console.log('\n=== REPORT ===');
  console.log(JSON.stringify(report, null, 2));
}

module.exports = {
  backtestDigit,
  backtestMultiplier,
  // Back-compat alias
  backtest: backtestDigit,
  // exposed for testing
  aggregateTicksToCandles,
};
