// Risk Calculator — pre-trade risk math.
//
// Given a signal, account state, and user limits, computes the responsible
// stake along with every adjustment that contributed to it. Every reduction
// from the raw half-Kelly number is exposed in the response, so the UI can
// show *why* a stake is what it is — not just hand the user a smaller number.
//
// Core formulas:
//   Kelly fraction:        f = (b·p − q) / b      where b=net payout, p=win rate, q=1−p
//   Half-Kelly:            f/2  (standard safety factor when win rate is estimated)
//   Drawdown brake:        scales stake DOWN as bankroll drops below starting
//   Volatility brake:      scales stake DOWN when regime volatility is abnormal
//   Correlation brake:     scales stake DOWN when open positions overlap
//   Hard caps:             min stake floor (Deriv 0.35), max % bankroll ceiling
//
// Forward-looking metrics:
//   Expected value per trade and over N trades
//   Probability of ruin (gambler's ruin formula)
//   95th-percentile worst-case loss across the next K trades (binomial tail)

const DEFAULT_LIMITS = {
  maxPctPerTrade: 0.08,   // hard cap: never more than 8% of bankroll
  minStake: 0.35,         // Deriv minimum
  ruinThresholdPct: 0.5,  // "ruin" = bankroll falls below 50% of starting
  worstStreakHorizon: 4,  // look ahead 4 trades for worst-case streak
};

function calculateRisk({
  bankroll,
  startingBankroll,
  todayPnL = 0,
  openPositions = [],
  signal,
  recentVolatility = { ratio: 1.0 },
  userLimits = {},
}) {
  const limits = { ...DEFAULT_LIMITS, ...userLimits };
  const winRate = clamp01(signal.calibratedWinRate ?? signal.confidence ?? 0);
  const payout = signal.expectedPayout ?? 0.95;

  // ── 1. Kelly base ──────────────────────────────────────────────────────────
  const kelly = kellyFraction(winRate, payout);
  const rawHalfKelly = bankroll * Math.max(0, kelly) * 0.5;

  // ── 2. Drawdown brake ──────────────────────────────────────────────────────
  // Reduce stake as drawdown deepens. At 25% DD, sized to 0.5×. At 50%+, 0.5×.
  const drawdownPct = startingBankroll > 0
    ? Math.max(0, (startingBankroll - bankroll) / startingBankroll)
    : 0;
  const ddMultiplier = 1 - Math.min(0.5, drawdownPct * 2);

  // ── 3. Volatility brake ────────────────────────────────────────────────────
  // If recent volatility is far from baseline, the regime is unstable.
  // Normal band: [0.7, 1.5]. Outside that, scale down.
  const volRatio = recentVolatility.ratio ?? 1.0;
  const volMultiplier = (volRatio >= 0.7 && volRatio <= 1.5) ? 1.0 : 0.7;

  // ── 4. Correlation brake ───────────────────────────────────────────────────
  // If we already have an open position on the same symbol or contract type,
  // this trade increases concentrated risk rather than diversifying it.
  const corrMultiplier = correlationAdjustment(openPositions, signal);

  // ── 5. Apply all multipliers ───────────────────────────────────────────────
  const adjusted = rawHalfKelly * ddMultiplier * volMultiplier * corrMultiplier;

  // ── 6. Hard caps ───────────────────────────────────────────────────────────
  const ceilingByPct = bankroll * limits.maxPctPerTrade;
  let recommendedStake = Math.min(adjusted, ceilingByPct);
  let bindingConstraint = identifyBinding({
    rawHalfKelly, adjusted, ceilingByPct, recommendedStake,
    ddMultiplier, volMultiplier, corrMultiplier,
  });

  if (recommendedStake < limits.minStake) {
    // If even the floor exceeds what risk math allows, the answer is "skip".
    return {
      recommendedStake: 0,
      tradeable: false,
      bindingConstraint: 'below_floor',
      reason: `Mathematical recommendation (${round2(recommendedStake)}) is below the ${limits.minStake} minimum stake. Skip this signal.`,
      diagnostics: diagnostics({
        winRate, payout, bankroll, startingBankroll, drawdownPct,
        kelly, rawHalfKelly, ddMultiplier, volMultiplier, corrMultiplier,
        adjusted, ceilingByPct,
      }),
    };
  }

  recommendedStake = round2(recommendedStake);

  // ── 7. Forward-looking metrics ─────────────────────────────────────────────
  const evPerTrade = (winRate * payout * recommendedStake) - ((1 - winRate) * recommendedStake);
  const ev100 = evPerTrade * 100;
  const ruinProb = probabilityOfRuin({
    bankroll, stake: recommendedStake, winRate, payout,
    thresholdPct: limits.ruinThresholdPct,
  });
  const worstStreakLosses = p95LossStreak(limits.worstStreakHorizon, winRate);
  const worstStreakLoss = worstStreakLosses * recommendedStake;

  return {
    recommendedStake,
    tradeable: true,
    bindingConstraint,

    // Sizing breakdown — every step exposed for UI transparency
    breakdown: {
      rawHalfKelly: round2(rawHalfKelly),
      drawdownBrake: { multiplier: round3(ddMultiplier), reductionPct: round3(1 - ddMultiplier) },
      volatilityBrake: { multiplier: volMultiplier, ratio: round3(volRatio) },
      correlationBrake: { multiplier: round3(corrMultiplier), openPositions: openPositions.length },
      ceilingByPct: round2(ceilingByPct),
      pctCapApplied: limits.maxPctPerTrade,
    },

    // Forward-looking metrics
    metrics: {
      expectedValuePerTrade: round2(evPerTrade),
      expectedValue100Trades: round2(ev100),
      probabilityOfRuin: round4(ruinProb),
      worstStreakLossUSD: round2(worstStreakLoss),
      worstStreakHorizon: limits.worstStreakHorizon,
      worstStreakLossesAt95Pct: worstStreakLosses,
      breakEvenWinRate: round4(1 / (1 + payout)),
    },

    // Account context echoed back
    context: {
      bankroll: round2(bankroll),
      startingBankroll: round2(startingBankroll),
      todayPnL: round2(todayPnL),
      drawdownPct: round4(drawdownPct),
      openPositionsCount: openPositions.length,
    },

    notes: explainAdjustments({
      ddMultiplier, volMultiplier, corrMultiplier, bindingConstraint,
      drawdownPct, volRatio, openPositions: openPositions.length,
      kelly,
    }),
  };
}

// ── Math helpers ─────────────────────────────────────────────────────────────

function kellyFraction(winRate, payout) {
  if (payout <= 0) return 0;
  const q = 1 - winRate;
  return (payout * winRate - q) / payout;
}

// Classical gambler's ruin (asymmetric payouts).
// Returns the probability that bankroll falls below `thresholdPct × bankroll`
// before doubling, given fixed-stake repeated bets at this win rate.
function probabilityOfRuin({ bankroll, stake, winRate, payout, thresholdPct = 0.5 }) {
  if (stake <= 0) return 0;
  const p = winRate;
  const q = 1 - winRate;
  // Convert to "units" of stake. n = current units above ruin level. T = target = doubling.
  const ruinLevel = bankroll * thresholdPct;
  const unitsAboveRuin = Math.max(1, Math.floor((bankroll - ruinLevel) / stake));
  const targetUnits = Math.max(unitsAboveRuin + 1, Math.floor(bankroll / stake));

  // Effective per-trade "ratio" — accounts for asymmetric payout.
  const r = q / (p * payout);

  if (Math.abs(r - 1) < 1e-9) {
    // Fair-equivalent game: linear ruin probability
    return 1 - (unitsAboveRuin / targetUnits);
  }
  const numerator = Math.pow(r, unitsAboveRuin) - Math.pow(r, targetUnits);
  const denominator = 1 - Math.pow(r, targetUnits);
  if (Math.abs(denominator) < 1e-12) return r > 1 ? 1 : 0;
  const ruinProb = numerator / denominator;
  return clamp01(ruinProb);
}

// Across N upcoming trades at this win rate, what's the worst-case loss
// count at the 95th percentile? Uses binomial tail.
function p95LossStreak(n, winRate) {
  const q = 1 - winRate;
  // Find smallest L such that P(losses ≥ L over n trades) ≤ 5%.
  // We tolerate any L in the tail with cumulative ≤ 0.05.
  let cumulative = 0;
  for (let losses = n; losses >= 0; losses--) {
    cumulative += binomialPMF(n, losses, q);
    if (cumulative >= 0.05) {
      return losses; // first crossing — this is the P95 worst case
    }
  }
  return 0;
}

function binomialPMF(n, k, p) {
  return binomialCoefficient(n, k) * Math.pow(p, k) * Math.pow(1 - p, n - k);
}

function binomialCoefficient(n, k) {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  k = Math.min(k, n - k);
  let c = 1;
  for (let i = 0; i < k; i++) {
    c = (c * (n - i)) / (i + 1);
  }
  return c;
}

function correlationAdjustment(openPositions, signal) {
  if (!openPositions || openPositions.length === 0) return 1.0;

  let mult = 1.0;
  for (const pos of openPositions) {
    if (pos.symbol === signal.symbol) {
      // Same symbol — direct correlation, halve risk allowance
      mult *= 0.7;
    } else if (pos.contractType === signal.contractType) {
      // Same contract family — partial correlation
      mult *= 0.85;
    } else {
      // Diversified — neutral
      mult *= 0.95;
    }
  }
  return Math.max(0.4, mult); // floor at 0.4 to avoid pathological reductions
}

function identifyBinding({ rawHalfKelly, adjusted, ceilingByPct, recommendedStake, ddMultiplier, volMultiplier, corrMultiplier }) {
  if (recommendedStake >= ceilingByPct - 0.005) return 'pct_cap';
  if (ddMultiplier < 0.99 && ddMultiplier <= volMultiplier && ddMultiplier <= corrMultiplier) return 'drawdown_brake';
  if (volMultiplier < 0.99 && volMultiplier <= corrMultiplier) return 'volatility_brake';
  if (corrMultiplier < 0.99) return 'correlation_brake';
  return 'kelly';
}

function explainAdjustments({ ddMultiplier, volMultiplier, corrMultiplier, bindingConstraint, drawdownPct, volRatio, openPositions, kelly }) {
  const notes = [];
  if (kelly <= 0) notes.push('Kelly fraction is zero or negative — this signal has no positive expected value at the calibrated win rate.');
  if (ddMultiplier < 0.99) notes.push(`Drawdown brake reduced stake by ${pct(1 - ddMultiplier)} (current drawdown: ${pct(drawdownPct)}).`);
  if (volMultiplier < 0.99) notes.push(`Volatility brake reduced stake by ${pct(1 - volMultiplier)} (regime volatility ratio: ${round3(volRatio)}, normal band 0.7–1.5).`);
  if (corrMultiplier < 0.99) notes.push(`Correlation brake reduced stake by ${pct(1 - corrMultiplier)} (${openPositions} open position${openPositions === 1 ? '' : 's'}).`);
  if (bindingConstraint === 'pct_cap') notes.push('Stake capped at the per-trade % limit — Kelly math wanted more.');
  if (notes.length === 0) notes.push('No adjustments applied — sizing matches half-Kelly with no brakes triggered.');
  return notes;
}

function diagnostics(d) {
  return {
    inputs: {
      winRate: round4(d.winRate),
      payout: d.payout,
      bankroll: round2(d.bankroll),
      drawdownPct: round4(d.drawdownPct),
    },
    intermediate: {
      kelly: round4(d.kelly),
      rawHalfKelly: round2(d.rawHalfKelly),
      ddMultiplier: round3(d.ddMultiplier),
      volMultiplier: round3(d.volMultiplier),
      corrMultiplier: round3(d.corrMultiplier),
      adjusted: round2(d.adjusted),
      ceilingByPct: round2(d.ceilingByPct),
    },
  };
}

// ── Tiny helpers ─────────────────────────────────────────────────────────────

function clamp01(x) { return Math.max(0, Math.min(1, x)); }
function round2(x)  { return Math.round(x * 100) / 100; }
function round3(x)  { return Math.round(x * 1000) / 1000; }
function round4(x)  { return Math.round(x * 10000) / 10000; }
function pct(x)     { return `${(x * 100).toFixed(1)}%`; }

module.exports = {
  calculateRisk,
  // Exposed for testing / reuse
  kellyFraction,
  probabilityOfRuin,
  p95LossStreak,
  binomialPMF,
};
