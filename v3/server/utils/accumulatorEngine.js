// Accumulator engine — emits ACCU signals when price action looks range-bound.
//
// Hypothesis: Deriv accumulator contracts pay growth_rate per tick that price
// stays inside a dynamic barrier band, knocking out (full stake loss) on the
// first cross. The bet is profitable when the recent regime is quiet and
// mean-reverting, NOT trending. This engine is the conceptual mirror of the
// multiplier engine: it fires when the multiplier engine would stay silent.
//
// Inputs: a CandleBuffer of 1-minute candles per symbol (shared with multiplier engine).
// Outputs: { product: 'ACCUMULATOR', strategy: 'ACCU', symbol, confidence,
//            suggestedGrowthRate, takeProfitFraction, expectedPayout, ... }
//
// Confidence formula (transparent):
//   lowVolScore     = 1.0 when atrRatio < 0.6, scaling down to 0 at 1.4    (50%)
//   tightnessScore  = inverse of (range/ATR) over last 20 candles          (30%)
//   noBreakoutScore = +0.10 if close NOT near 20-period extreme            (20%)
//
// Notes:
//   - No stop-loss in the signal — the dynamic barrier knock-out IS the stop.
//   - takeProfitFraction defaults to 0.20 (20% of stake target).
//   - growth_rate is selected from the catalog: the smallest one is safest
//     (widest barrier) — preferred when conviction is lower.

const { getBuffer } = require('./candleBuffer');
const { getGrowthRates } = require('./contractCatalog');

const PARAMS = {
  atrPeriod: 14,
  baselineWindow: 50,
  tightnessLookback: 20,
  minCandles: 30,
  minConfidence: 0.55,
  takeProfitFraction: 0.20,   // target profit as fraction of stake
  cooldownMs: 5 * 60_000,     // 5 minutes between signals — quiet regimes don't change fast
};

const _lastSignalAt = {};

class AccumulatorEngine {
  constructor(params = {}) {
    this.params = { ...PARAMS, ...params };
  }

  onCandleClose(symbol, granularity = 60) {
    const buffer = getBuffer(symbol, granularity);
    if (buffer.size < this.params.minCandles) return null;

    const now = Date.now();
    if (_lastSignalAt[symbol] && now - _lastSignalAt[symbol] < this.params.cooldownMs) return null;

    const closes = buffer.closes();
    const highs  = buffer.highs();
    const lows   = buffer.lows();
    const lastClose = closes[closes.length - 1];

    const atr = atrFromOHLC(highs, lows, closes, this.params.atrPeriod);
    if (!Number.isFinite(atr) || atr <= 0) return null;

    const baselineAtr = avgRange(highs, lows, this.params.baselineWindow);
    if (!Number.isFinite(baselineAtr) || baselineAtr <= 0) return null;

    const atrRatio = atr / baselineAtr;
    // Strictly require ATR materially below baseline. atrRatio of 1.0 (current
    // matches recent average) is NOT quiet — it's normal. Only scores when
    // we're genuinely calmer than recent context.
    const lowVolScore = scaleDown(atrRatio, 0.5, 0.95);
    if (lowVolScore <= 0) return null;

    // Tightness: how compressed has the last N candles' total range been
    // relative to the ATR? Lower ratio = tighter range = better for accumulators.
    const recentHighs = highs.slice(-this.params.tightnessLookback);
    const recentLows  = lows.slice(-this.params.tightnessLookback);
    const totalRange = Math.max(...recentHighs) - Math.min(...recentLows);
    const tightness = totalRange / atr;          // typically 5-30
    const tightnessScore = scaleDown(tightness, 8, 25);

    // No breakout — close should be sitting comfortably inside the recent range
    const rangeMin = Math.min(...recentLows);
    const rangeMax = Math.max(...recentHighs);
    const positionInRange = (lastClose - rangeMin) / Math.max(1e-9, rangeMax - rangeMin);
    const noBreakoutBonus = (positionInRange > 0.2 && positionInRange < 0.8) ? 1 : 0.3;

    const confidence =
      0.50 * lowVolScore +
      0.30 * tightnessScore +
      0.20 * noBreakoutBonus;

    if (confidence < this.params.minConfidence) return null;

    // Pick a growth rate from the catalog. Prefer the median when confidence
    // is mid-range, the lowest (widest barrier) when confidence is low, the
    // highest (tightest barrier, fastest payout) when confidence is high.
    const rates = getGrowthRates(symbol);
    const fallbackRates = [0.01, 0.02, 0.03, 0.04, 0.05];
    const available = rates.length > 0 ? rates : fallbackRates;
    const sorted = [...available].sort((a, b) => a - b);
    let suggestedGrowthRate;
    if      (confidence >= 0.75) suggestedGrowthRate = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.7))];
    else if (confidence >= 0.65) suggestedGrowthRate = sorted[Math.floor(sorted.length / 2)];
    else                         suggestedGrowthRate = sorted[0];

    // Approximate ticks-to-target: (1 + r)^N − 1 ≥ takeProfitFraction
    const ticksToTarget = Math.max(1, Math.ceil(
      Math.log(1 + this.params.takeProfitFraction) / Math.log(1 + suggestedGrowthRate),
    ));

    _lastSignalAt[symbol] = now;

    return {
      id: `ACCU-${symbol}-${now}`,
      product: 'ACCUMULATOR',
      strategy: 'ACCU',
      contractType: 'ACCU',
      symbol,
      confidence: round4(confidence),
      score: round4(confidence),
      suggestedGrowthRate,
      takeProfitFraction: this.params.takeProfitFraction,
      ticksToTarget,
      entryPrice: round5(lastClose),
      atr: round5(atr),
      atrRatio: round3(atrRatio),
      // R:R for risk calculator: win pays takeProfitFraction, loss costs 1.0
      expectedPayout: round4(this.params.takeProfitFraction),
      timestamp: now,
      breakdown: {
        atrRatio:    { value: round3(atrRatio),       score: lowVolScore,    label: 'ATR vs baseline' },
        tightness:   { value: round3(tightness),      score: tightnessScore, label: 'Range / ATR' },
        position:    { value: round3(positionInRange),score: noBreakoutBonus,label: 'Position in range' },
      },
    };
  }
}

// ── Indicators ───────────────────────────────────────────────────────────────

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
  const seed = trs.slice(0, period).reduce((s, v) => s + v, 0) / period;
  let atr = seed;
  for (let i = period; i < trs.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
  }
  return atr;
}

function avgRange(highs, lows, window) {
  const n = Math.min(window, highs.length);
  if (n === 0) return NaN;
  let sum = 0;
  for (let i = highs.length - n; i < highs.length; i++) {
    sum += highs[i] - lows[i];
  }
  return sum / n;
}

// scaleDown(x, a, b): returns 1 when x ≤ a, 0 when x ≥ b, linear in between.
function scaleDown(x, a, b) {
  if (x <= a) return 1;
  if (x >= b) return 0;
  return 1 - (x - a) / (b - a);
}

function round3(x) { return Math.round(x * 1000) / 1000; }
function round4(x) { return Math.round(x * 10000) / 10000; }
function round5(x) { return Math.round(x * 100000) / 100000; }

module.exports = {
  AccumulatorEngine,
  PARAMS,
  // exposed for tests
  atrFromOHLC, avgRange, scaleDown,
};
