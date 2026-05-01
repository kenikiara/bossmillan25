// Multiplier engine — emits MULTUP / MULTDOWN signals from candle data.
//
// Hypothesis being tested: short-term trends in synthetic indices have
// measurable persistence over a small handful of candles, especially when
// the EMA spread is wide relative to recent ATR (i.e. the move is "clean"
// vs noise). Whether this hypothesis survives backtesting is the whole
// reason for the calibration infrastructure — emit signals, log them,
// validate honestly.
//
// Inputs: a CandleBuffer (from candleBuffer.js) of 1-minute candles per symbol.
// Outputs: { product, strategy, symbol, confidence, suggestedMultiplier,
//            stopLossPrice, takeProfitPrice, expectedPayout, ... }
//
// Confidence formula (transparent, no magic):
//   spreadScore  = clamp(|emaShort − emaLong| / atr, 0, 2) / 2     (50%)
//   slopeScore   = sign-aligned slope of emaShort over last 5      (25%)
//   breakoutBonus= +0.10 if close beyond N-period high/low         (15%)
//   atrFitScore  = 1 if atrRatio in [0.7, 1.5] else 0.6           (10%)

const { getBuffer } = require('./candleBuffer');
const { getMultipliers } = require('./contractCatalog');

// Tunables — these are the inputs that backtesting will eventually calibrate.
const PARAMS = {
  emaShort: 9,
  emaLong: 21,
  atrPeriod: 14,
  breakoutLookback: 20,
  minCandles: 30,           // need at least this many candles before signaling
  minConfidence: 0.55,      // below this, no signal
  stopLossAtrMult: 1.5,
  takeProfitAtrMult: 2.5,   // 1.67 R:R
  cooldownMs: 60_000,       // one signal per symbol per minute max
};

const _lastSignalAt = {}; // symbol → timestamp

class MultiplierEngine {
  constructor(params = {}) {
    this.params = { ...PARAMS, ...params };
  }

  // Called when a new candle closes. Returns a signal or null.
  onCandleClose(symbol, granularity = 60) {
    const buffer = getBuffer(symbol, granularity);
    if (buffer.size < this.params.minCandles) return null;

    const now = Date.now();
    if (_lastSignalAt[symbol] && now - _lastSignalAt[symbol] < this.params.cooldownMs) return null;

    const closes = buffer.closes();
    const highs  = buffer.highs();
    const lows   = buffer.lows();
    const lastClose = closes[closes.length - 1];

    const emaShort = ema(closes, this.params.emaShort);
    const emaLong  = ema(closes, this.params.emaLong);
    const atr      = atrFromOHLC(highs, lows, closes, this.params.atrPeriod);
    if (!Number.isFinite(emaShort) || !Number.isFinite(emaLong) || !Number.isFinite(atr) || atr <= 0) return null;

    const spread = emaShort - emaLong;
    const direction = spread > 0 ? 'UP' : spread < 0 ? 'DOWN' : null;
    if (!direction) return null;

    // Component scores
    const spreadScore = clamp01(Math.abs(spread) / atr / 2);              // 0 → 1
    const slopeScore  = slopeAligned(closes, this.params.emaShort, direction); // 0 → 1
    const breakoutBonus = breakoutBeyond(highs, lows, lastClose, this.params.breakoutLookback, direction) ? 0.1 : 0;
    const atrFitScore = atrInBand(atr, closes) ? 1 : 0.6;

    const confidence =
      0.50 * spreadScore +
      0.25 * slopeScore +
      0.15 * breakoutBonus +
      0.10 * atrFitScore;

    if (confidence < this.params.minConfidence) return null;

    // Pick the lowest available multiplier from the catalog (least leverage =
    // smallest stake at risk per ATR move). Falls back to 100 if catalog empty.
    const mults = getMultipliers(symbol);
    const suggestedMultiplier = mults.length > 0 ? mults[0] : 100;

    // Stop-loss / take-profit as price points (absolute, not %)
    const slDelta = atr * this.params.stopLossAtrMult;
    const tpDelta = atr * this.params.takeProfitAtrMult;
    const stopLossPrice   = direction === 'UP' ? lastClose - slDelta : lastClose + slDelta;
    const takeProfitPrice = direction === 'UP' ? lastClose + tpDelta : lastClose - tpDelta;

    // Expected payout as R-multiple. For risk calculator: payout in stake-units.
    // Simplified: at TP hit, profit ≈ stake × (tpDelta / slDelta). At SL hit, loss = stake.
    // So expectedPayout (net) = takeProfitMult / stopLossMult.
    const expectedPayout = this.params.takeProfitAtrMult / this.params.stopLossAtrMult;

    _lastSignalAt[symbol] = now;

    return {
      id: `MULT-${symbol}-${direction}-${now}`,
      product: 'MULTIPLIER',
      strategy: direction === 'UP' ? 'MULTUP' : 'MULTDOWN',
      contractType: direction === 'UP' ? 'MULTUP' : 'MULTDOWN',
      symbol,
      confidence: round4(confidence),
      score: round4(confidence),
      suggestedMultiplier,
      entryPrice: round5(lastClose),
      stopLossPrice: round5(stopLossPrice),
      takeProfitPrice: round5(takeProfitPrice),
      stopLossDelta: round5(slDelta),
      takeProfitDelta: round5(tpDelta),
      atr: round5(atr),
      expectedPayout: round4(expectedPayout),
      timestamp: now,
      breakdown: {
        emaShort: { value: round5(emaShort), score: spreadScore, label: 'EMA9' },
        emaLong:  { value: round5(emaLong),  score: spreadScore, label: 'EMA21' },
        spread:   { value: round5(spread),   score: spreadScore, label: 'Spread / ATR' },
        slope:    { value: round4(slopeScore), score: slopeScore, label: 'Slope alignment' },
        breakout: { value: breakoutBonus > 0 ? 'yes' : 'no', score: breakoutBonus * 6.7, label: 'N-period breakout' },
        atrFit:   { value: round5(atr), score: atrFitScore, label: 'ATR fit' },
      },
    };
  }
}

// ── Indicators ───────────────────────────────────────────────────────────────

function ema(values, period) {
  if (!Array.isArray(values) || values.length < period) return NaN;
  const k = 2 / (period + 1);
  let prev = values.slice(0, period).reduce((s, v) => s + v, 0) / period;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
  }
  return prev;
}

function atrFromOHLC(highs, lows, closes, period) {
  if (highs.length < period + 1) return NaN;
  const trs = [];
  for (let i = 1; i < closes.length; i++) {
    const tr = Math.max(
      highs[i] - lows[i],
      Math.abs(highs[i] - closes[i - 1]),
      Math.abs(lows[i]  - closes[i - 1]),
    );
    trs.push(tr);
  }
  // Wilder's ATR — RMA of true range
  const seed = trs.slice(0, period).reduce((s, v) => s + v, 0) / period;
  let atr = seed;
  for (let i = period; i < trs.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
  }
  return atr;
}

function slopeAligned(closes, lookback, direction) {
  // 1 if last `lookback` closes are monotonically aligned with direction; less if mixed.
  const recent = closes.slice(-lookback);
  if (recent.length < lookback) return 0;
  let aligned = 0;
  for (let i = 1; i < recent.length; i++) {
    if (direction === 'UP'   && recent[i] > recent[i - 1]) aligned++;
    if (direction === 'DOWN' && recent[i] < recent[i - 1]) aligned++;
  }
  return aligned / (recent.length - 1);
}

function breakoutBeyond(highs, lows, lastClose, lookback, direction) {
  if (highs.length < lookback + 1) return false;
  // Compare to range BEFORE the latest candle
  const priorHighs = highs.slice(-lookback - 1, -1);
  const priorLows  = lows.slice(-lookback - 1, -1);
  if (direction === 'UP')   return lastClose > Math.max(...priorHighs);
  if (direction === 'DOWN') return lastClose < Math.min(...priorLows);
  return false;
}

function atrInBand(atr, closes) {
  // ATR should be within a "normal" band relative to the rolling 50-bar avg.
  if (closes.length < 50) return true;
  // Approximate baseline: stdev-ish on the last 50 closes
  const window = closes.slice(-50);
  const mean = window.reduce((s, v) => s + v, 0) / window.length;
  const variance = window.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / window.length;
  const stdev = Math.sqrt(variance);
  if (stdev <= 0) return true;
  const ratio = atr / stdev;
  return ratio >= 0.5 && ratio <= 2.0;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function clamp01(x) { return Math.max(0, Math.min(1, x)); }
function round4(x)  { return Math.round(x * 10000) / 10000; }
function round5(x)  { return Math.round(x * 100000) / 100000; }

module.exports = {
  MultiplierEngine,
  PARAMS,
  // exposed for testing
  ema, atrFromOHLC, slopeAligned, breakoutBeyond, atrInBand,
};
