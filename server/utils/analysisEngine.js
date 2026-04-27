'use strict';

class TickBuffer {
  constructor(maxSize = 500) {
    this.maxSize = maxSize;
    this.ticks = [];
  }

  push(tick) {
    this.ticks.push(tick);
    if (this.ticks.length > this.maxSize) this.ticks.shift();
  }

  get size() { return this.ticks.length; }
  get last() { return this.ticks[this.ticks.length - 1]; }
  get digits() { return this.ticks.map(t => t.digit); }
}

class ProbabilityEngine {
  calculateFrequency(digits) {
    const counts = new Array(10).fill(0);
    for (const d of digits) counts[d]++;
    return counts.map(c => c / digits.length);
  }

  calculateTransitions(digits) {
    const matrix = Array.from({ length: 10 }, () => new Array(10).fill(0));
    for (let i = 0; i < digits.length - 1; i++) {
      matrix[digits[i]][digits[i + 1]]++;
    }
    return matrix.map(row => {
      const total = row.reduce((a, b) => a + b, 0);
      return total > 0 ? row.map(v => v / total) : new Array(10).fill(0.1);
    });
  }

  detectStreaks(digits) {
    if (!digits.length) return { digit: -1, length: 0 };
    const last = digits[digits.length - 1];
    let len = 1;
    for (let i = digits.length - 2; i >= 0; i--) {
      if (digits[i] === last) len++;
      else break;
    }
    return { digit: last, length: len };
  }

  measureVolatility(ticks) {
    if (ticks.length < 2) return 0;
    const intervals = [];
    for (let i = 1; i < ticks.length; i++) {
      intervals.push(ticks[i].timestamp - ticks[i - 1].timestamp);
    }
    const mean = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    if (mean === 0) return 0;
    const variance = intervals.reduce((a, b) => a + (b - mean) ** 2, 0) / intervals.length;
    return Math.sqrt(variance) / mean;
  }
}

class ScoreAggregator {
  constructor(weights = { frequency: 0.30, transition: 0.25, streak: 0.25, volatility: 0.20 }) {
    this.weights = weights;
  }

  aggregate(engine, buffer) {
    if (buffer.size < 50) return null;

    const digits = buffer.digits;
    const freq = engine.calculateFrequency(digits);
    const transitions = engine.calculateTransitions(digits);
    const streak = engine.detectStreaks(digits);
    const volatility = engine.measureVolatility(buffer.ticks);
    const currentDigit = buffer.last.digit;

    // Bias away from prolonged streaks (mean reversion)
    const streakDist = new Array(10).fill(0.1);
    if (streak.length >= 3) {
      const penalty = Math.min(0.09, streak.length * 0.005);
      streakDist[streak.digit] = 0.1 - penalty;
      const boost = penalty / 9;
      for (let d = 0; d < 10; d++) {
        if (d !== streak.digit) streakDist[d] = 0.1 + boost;
      }
    }

    const volFactor = Math.max(0, 1 - volatility * 0.5);
    const w = this.weights;

    const rawScores = new Array(10).fill(0).map((_, d) =>
      w.frequency * freq[d] +
      w.transition * transitions[currentDigit][d] +
      w.streak * streakDist[d] +
      w.volatility * (volFactor * freq[d] + (1 - volFactor) * 0.1)
    );

    const total = rawScores.reduce((a, b) => a + b, 0);
    const scores = rawScores.map(s => s / total);

    const maxScore = Math.max(...scores);
    const bestDigit = scores.indexOf(maxScore);
    const confidence = parseFloat((maxScore * 100).toFixed(2));

    return { scores, bestDigit, confidence, frequency: freq, transitions, streak, volatility };
  }
}

module.exports = { TickBuffer, ProbabilityEngine, ScoreAggregator };
