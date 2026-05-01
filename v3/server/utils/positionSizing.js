// Kelly criterion and position sizing utilities.
// All functions use HALF-Kelly as the safe default — full-Kelly assumes
// a perfectly known win rate, which a backtested estimate never is.

function kellyFraction(winRate, payout) {
  const b = payout;   // net payout on win (e.g. 0.95 for Deriv digits)
  const p = winRate;
  const q = 1 - p;
  return Math.max(0, (b * p - q) / b);
}

function halfKellyStake(bankroll, winRate, payout) {
  const f = kellyFraction(winRate, payout);
  const raw = bankroll * f * 0.5;
  return Math.floor(raw * 100) / 100; // round down to 2dp
}

// Plan B sizing: half-Kelly base, adjusted by regime score and AI signal.
function planBStake(bankroll, calibratedWinRate, regimeScore, aiAdjustment, payout = 0.95) {
  const base = halfKellyStake(bankroll, calibratedWinRate, payout);

  // Regime multiplier: 1.0 at score=65, up to 1.5 at score=100
  const regimeMult = 1.0 + Math.max(0, (regimeScore - 65) / 70);

  // AI multiplier: -1 → 0.7×, 0 → 1.0×, +1 → 1.3×
  const aiMult = 1.0 + (aiAdjustment * 0.3);

  const sized = base * regimeMult * aiMult;
  // Hard cap at 8% of bankroll
  return Math.min(Math.floor(sized * 100) / 100, bankroll * 0.08);
}

// Apply hard floor and cap to a computed stake.
function clampStake(stake, bankroll, { minStake = 0.35, maxPct = 0.08 } = {}) {
  return Math.max(minStake, Math.min(stake, bankroll * maxPct));
}

module.exports = { kellyFraction, halfKellyStake, planBStake, clampStake };
