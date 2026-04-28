'use strict';

// Analyzes tick history to predict Deriv "Matches/Differs" last digit.
// Strategy: digits that are statistically "cold" (underrepresented or
// absent for many ticks) have a higher-than-base probability of appearing.

class MatchesEngine {
  analyze(ticks) {
    if (ticks.length < 20) return null;

    const window = ticks.slice(-100);
    const n = window.length;
    const freq = new Array(10).fill(0);
    for (const t of window) freq[t.digit]++;

    const expected = n / 10; // 10% per digit
    const candidates = [];

    for (let d = 0; d <= 9; d++) {
      const absence = this._absenceTicks(ticks, d);
      // How much below expected frequency (0 = at expected, 1 = never appeared)
      const coldness = Math.max(0, (expected - freq[d]) / expected);
      // Absence score capped at 30 ticks (full weight)
      const absenceScore = Math.min(absence / 30, 1);
      const score = coldness * 0.55 + absenceScore * 0.45;
      candidates.push({ digit: d, score, count: freq[d], absence });
    }

    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];

    // Confidence: base 10% + score mapped to [0, 58%], cap 68%
    const confidence = Math.min(68, Math.round(10 + best.score * 58));

    // Fewer max entries when digit is very overdue (likely hits fast)
    const maxEntries = best.absence >= 22 ? 2 : best.absence >= 13 ? 3 : 4;

    const strength =
      confidence >= 55 ? 'STRONG' :
      confidence >= 42 ? 'MODERATE' : 'WEAK';

    // Cold = statistically due, Hot = recently dominant (avoid)
    const coldDigits = candidates.slice(0, 3).map(c => c.digit);
    const hotDigits = [...candidates]
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)
      .map(c => c.digit);

    return {
      predictedDigit: best.digit,
      confidence,
      strength,
      maxEntries,
      coldDigits,
      hotDigits,
      absenceTicks: best.absence,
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
