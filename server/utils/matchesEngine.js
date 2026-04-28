'use strict';

// Analyzes tick history to predict Deriv DIGITMATCH (Matches/Differs) last digit.
//
// Strategy: digits that are statistically "cold" — underrepresented in recent
// history or absent for many consecutive ticks — have above-base-rate probability
// of appearing next. Base rate = 10% (1 in 10 for uniform synthetic RNG).
//
// Confidence maps to a realistic edge range [10%, 68%].
// safeRuns = recommended max entries on one signal before abandoning.

class MatchesEngine {
  analyze(ticks) {
    if (ticks.length < 20) return null;

    const window = ticks.slice(-100);
    const n = window.length;
    const freq = new Array(10).fill(0);
    for (const t of window) freq[t.digit]++;

    const expected = n / 10;
    const candidates = [];

    for (let d = 0; d <= 9; d++) {
      const absence  = this._absenceTicks(ticks, d);
      const coldness = Math.max(0, (expected - freq[d]) / expected);
      // 55% weight coldness (frequency deviation), 45% absence (streak of misses)
      const score    = coldness * 0.55 + Math.min(absence / 30, 1) * 0.45;
      candidates.push({ digit: d, score, count: freq[d], absence });
    }

    candidates.sort((a, b) => b.score - a.score);
    const best   = candidates[0];
    const second = candidates[1];

    // Confidence: base 10% + score mapped to extra edge, capped at 68%
    const confidence = Math.min(68, Math.round(10 + best.score * 58));

    // Safe runs: how many consecutive entries this signal supports before stopping
    // Digit very overdue → fewer runs needed (should hit fast)
    const safeRuns =
      best.absence >= 22 ? 2 :
      best.absence >= 13 ? 3 : 4;

    const strength =
      confidence >= 55 ? 'STRONG'   :
      confidence >= 42 ? 'MODERATE' : 'WEAK';

    // Barrier: the digit value as a string — this is the exact Deriv API field
    const barrier = String(best.digit);

    // Cold = statistically due (target), Hot = recently dominant (avoid)
    const coldDigits = candidates.slice(0, 3).map(c => c.digit);
    const hotDigits  = [...candidates]
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)
      .map(c => c.digit);

    return {
      predictedDigit: best.digit,
      barrier,           // exact Deriv API proposal field value
      confidence,
      strength,
      safeRuns,
      coldDigits,
      hotDigits,
      absenceTicks:  best.absence,
      ticksAnalyzed: n,
    };
  }

  _absenceTicks(ticks, digit) {
    for (let i = ticks.length - 1; i >= 0; i--) {
      if (ticks[i].digit === digit) return ticks.length - 1 - i;
    }
    return ticks.length;
  }
}

module.exports = new MatchesEngine();
