// Regime detector — Layer 2 of the Plan B three-layer signal filter.
// Computes a tradability score on a 500-tick rolling window.
// Score ≥ 65 → regime is "active" (non-uniform distribution, stable volatility).

const { chiSquaredVsUniform } = require('./analysisEngine');
const { loadTicks } = require('./tickArchive');

// Per-symbol baseline variance (loaded at startup from archive).
// Falls back to a generous default so the system doesn't block all signals
// before enough data has been collected.
const baselineVariance = {};

function loadBaseline(symbol) {
  try {
    const now = new Date();
    const toMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const fromDate = new Date(now - 30 * 24 * 60 * 60 * 1000);
    const fromMonth = `${fromDate.getFullYear()}-${String(fromDate.getMonth() + 1).padStart(2, '0')}`;
    const ticks = loadTicks(symbol, fromMonth, toMonth);
    if (ticks.length < 200) return;
    const digits = ticks.map(t => t.digit);
    baselineVariance[symbol] = _variance(digits);
  } catch (_) {
    // silently skip — no archive yet
  }
}

function _variance(arr) {
  if (arr.length < 2) return 8.25; // uniform distribution variance = (99-1)/12 ≈ 8.25 for digits 0-9
  const mean = arr.reduce((s, v) => s + v, 0) / arr.length;
  return arr.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / arr.length;
}

// Accepts a TickBuffer or plain array of digit values.
function regimeScore(tickBufferOrDigits) {
  const digits = Array.isArray(tickBufferOrDigits)
    ? tickBufferOrDigits
    : tickBufferOrDigits.digits;

  const recent = digits.slice(-500);
  if (recent.length < 500) {
    return { score: 0, active: false, chiSq: 0, volRatio: 1, reason: 'insufficient_data' };
  }

  // Component 1: chi-squared vs uniform (max 50 points)
  const counts = Array(10).fill(0);
  recent.forEach(d => counts[d]++);
  const chiSq = chiSquaredVsUniform(counts, recent.length);
  const chiComponent = Math.min(50, (chiSq / 25) * 50);

  // Component 2: tick-to-tick volatility vs baseline (max 50 points)
  const recentVar = _variance(recent);
  const symbol = tickBufferOrDigits.symbol; // may be undefined for plain arrays
  const baseVar = (symbol && baselineVariance[symbol]) ?? 8.25;
  const volRatio = recentVar / baseVar;
  const volComponent = (volRatio > 0.5 && volRatio < 2.0) ? 50 : 20;

  const score = Math.round(chiComponent + volComponent);

  return { score, active: score >= 65, chiSq: +chiSq.toFixed(2), volRatio: +volRatio.toFixed(3) };
}

module.exports = { regimeScore, loadBaseline };
