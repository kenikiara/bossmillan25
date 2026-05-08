// Pip precision is sourced from the contract catalog (which loads from Deriv's
// active_symbols call). Falls back to a static table for offline use.
const { getPipSize } = require('./contractCatalog');

function extractLastDigit(quote, symbol) {
  const pip = getPipSize(symbol);
  const fixed = Number(quote).toFixed(pip); // e.g. "100.100"
  const cleaned = fixed.replace('.', '');   // "100100"
  return parseInt(cleaned[cleaned.length - 1], 10);
}

// Chi-squared statistic vs uniform distribution over 10 digits.
// df=9, critical value at p<0.05 = 16.92
function chiSquaredVsUniform(digitCounts, sampleSize) {
  const expected = sampleSize / 10;
  return digitCounts.reduce((sum, c) => sum + Math.pow(c - expected, 2) / expected, 0);
}

const CHI_SQ_THRESHOLD = 16.92; // p < 0.05, df = 9

class TickBuffer {
  constructor(maxSize = 1000) {
    this.ticks = [];
    this.maxSize = maxSize;
  }
  push(tick) {
    this.ticks.push(tick);
    if (this.ticks.length > this.maxSize) this.ticks.shift();
  }
  get digits() { return this.ticks.map((t) => t.digit); }
  get size() { return this.ticks.length; }
}

class AnalysisEngine {
  constructor() {
    this.buffers = {};
    this._lastEmit = {}; // signalId -> timestamp (stability gate)
    this._pending = []; // outcome tracking
  }

  processTick(symbol, rawTick) {
    if (!this.buffers[symbol]) this.buffers[symbol] = new TickBuffer(1000);
    const digit = extractLastDigit(rawTick.quote, symbol);
    this.buffers[symbol].push({ ...rawTick, digit });

    const outcomes = this._resolveOutcomes(symbol, digit, this.buffers[symbol].size);
    const signals  = this._stableSignals(symbol);
    const lhf      = this._lowHangingFruit(symbol);

    return { signals, outcomes, lhf };
  }

  // Returns true if the recent digit window passes the chi-squared gate.
  _chiSquaredGate(digits) {
    if (digits.length < 100) return false; // not enough data
    const window = digits.slice(-500);
    const counts = Array(10).fill(0);
    window.forEach(d => counts[d]++);
    return chiSquaredVsUniform(counts, window.length) >= CHI_SQ_THRESHOLD;
  }

  // ── Signal generation ────────────────────────────────────────────────────────

  _stableSignals(symbol) {
    const buffer = this.buffers[symbol];
    if (!buffer || buffer.size < 30) return [];

    const digits = buffer.digits;

    // Gate all signals: distribution must be statistically non-uniform.
    if (!this._chiSquaredGate(digits)) return [];

    const raw = [];

    // Best Matches
    let bestMatch = null;
    for (let d = 0; d <= 9; d++) {
      const s = this._scoreMatches(digits, d);
      if (!bestMatch || s.confidence > bestMatch.confidence) bestMatch = { digit: d, ...s };
    }
    if (bestMatch && bestMatch.confidence >= 0.65)
      raw.push({ id: `${symbol}-MATCHES`, symbol, strategy: 'MATCHES', ...bestMatch, timestamp: Date.now() });

    // Best Differs
    let bestDiffer = null;
    for (let d = 0; d <= 9; d++) {
      const s = this._scoreDiffers(digits, d);
      if (!bestDiffer || s.confidence > bestDiffer.confidence) bestDiffer = { digit: d, ...s };
    }
    if (bestDiffer && bestDiffer.confidence >= 0.70)
      raw.push({ id: `${symbol}-DIFFERS`, symbol, strategy: 'DIFFERS', ...bestDiffer, timestamp: Date.now() });

    // Over / Under
    const over  = this._scoreOverUnder(digits, 4, 'OVER');
    if (over.confidence  >= 0.65) raw.push({ id: `${symbol}-OVER-4`,  symbol, strategy: 'OVER',  barrier: 4, ...over,  timestamp: Date.now() });
    const under = this._scoreOverUnder(digits, 4, 'UNDER');
    if (under.confidence >= 0.65) raw.push({ id: `${symbol}-UNDER-4`, symbol, strategy: 'UNDER', barrier: 4, ...under, timestamp: Date.now() });

    // Even / Odd
    const even = this._scoreEvenOdd(digits, 'EVEN');
    if (even.confidence >= 0.65) raw.push({ id: `${symbol}-EVEN`, symbol, strategy: 'EVEN', ...even, timestamp: Date.now() });
    const odd = this._scoreEvenOdd(digits, 'ODD');
    if (odd.confidence >= 0.65) raw.push({ id: `${symbol}-ODD`, symbol, strategy: 'ODD', ...odd, timestamp: Date.now() });

    // Stability gate: only emit if last emit was >15s ago
    const now = Date.now();
    return raw.filter((s) => {
      const last = this._lastEmit[s.id] || 0;
      if (now - last >= 15000) { this._lastEmit[s.id] = now; return true; }
      return false;
    });
  }

  // ── Low Hanging Fruit — returns top 3 candidates ──────────────────────────

  _lowHangingFruit(symbol) {
    const buffer = this.buffers[symbol];
    if (!buffer || buffer.size < 30) return [];

    const digits  = buffer.digits;
    const candidates = [];
    const now = Date.now();

    // === MATCHES: overdue digits ===
    for (let d = 0; d <= 9; d++) {
      let streak = 0;
      for (let i = digits.length - 1; i >= 0; i--) {
        if (digits[i] === d) break;
        streak++;
      }
      if (streak < 8) continue;

      const freq100 = digits.slice(-100).filter(x => x === d).length;
      const freqBonus = freq100 < 7 ? 0.08 : 0;
      const score = Math.min(streak / 22 + freqBonus, 1.0);

      candidates.push({
        id: `${symbol}-LHF-MATCH-${d}`,
        symbol,
        strategy: 'MATCHES',
        digit: d,
        score,
        title: streak >= 16
          ? `Digit ${d} urgently overdue`
          : `Digit ${d} is overdue`,
        simpleReason: `Digit ${d} has not appeared in the last ${streak} ticks. Statistically, any digit should appear every ~10 ticks.${freq100 < 7 ? ` It's also below average frequency (${freq100}/100 ticks).` : ''}`,
        statsLine: `Last seen: ${streak} ticks ago • ${freq100}x in last 100 ticks`,
        steps: [
          `Open Deriv.com → Trader`,
          `Select instrument: ${_friendlyName(symbol)}`,
          `Trade type: Digits → Matches`,
          `Prediction digit: ${d}`,
          `Duration: 1 tick`,
          `Enter stake amount`,
          `Click BUY — you have 30 seconds!`,
        ],
        duration: 1,
        streak,
        timestamp: now,
      });
    }

    // === DIFFERS: hot (overappearing) digit ===
    const last20 = digits.slice(-20);
    for (let d = 0; d <= 9; d++) {
      const count = last20.filter(x => x === d).length;
      if (count < 5) continue;

      const pct = Math.round(count / 20 * 100);
      const score = Math.min((count - 2) / 6, 1.0);

      candidates.push({
        id: `${symbol}-LHF-DIFFER-${d}`,
        symbol,
        strategy: 'DIFFERS',
        digit: d,
        score,
        title: `Digit ${d} is running hot`,
        simpleReason: `Digit ${d} appeared ${count} times in the last 20 ticks (${pct}% vs expected 10%). Hot digits tend to cool down — trade DIFFERS.`,
        statsLine: `${count}x in last 20 ticks (${pct}%) • Expected: ~2x (10%)`,
        steps: [
          `Open Deriv.com → Trader`,
          `Select instrument: ${_friendlyName(symbol)}`,
          `Trade type: Digits → Differs`,
          `Prediction: ${d} (the digit to avoid)`,
          `Duration: 1 tick`,
          `Enter stake amount`,
          `Click BUY — you have 30 seconds!`,
        ],
        duration: 1,
        timestamp: now,
      });
    }

    // === OVER/UNDER: trend bias ===
    const last50  = digits.slice(-50);
    const last100 = digits.slice(-100);
    const last10  = digits.slice(-10);

    const overRate50  = last50.length  ? last50.filter(d => d > 4).length / last50.length   : 0.5;
    const overRate100 = last100.length ? last100.filter(d => d > 4).length / last100.length : 0.5;
    const overRate10  = last10.length  ? last10.filter(d => d > 4).length / last10.length   : 0.5;

    if (overRate50 > 0.60) {
      const score = Math.min((overRate50 - 0.5) * 3.5, 1.0);
      const pct50  = Math.round(overRate50  * 100);
      const pct100 = Math.round(overRate100 * 100);
      const momentum = overRate10 > 0.65;

      candidates.push({
        id: `${symbol}-LHF-OVER`,
        symbol,
        strategy: 'OVER',
        barrier: 4,
        score: momentum ? Math.min(score + 0.1, 1) : score,
        title: overRate50 > 0.68 ? 'Strong OVER trend' : 'OVER bias detected',
        simpleReason: `${pct50}% of the last 50 ticks ended above 4 (digits 5-9).${momentum ? ` Last 10 ticks: ${Math.round(overRate10*100)}% over — momentum is strong!` : ''}`,
        statsLine: `Last 50 ticks: ${pct50}% over • Last 100 ticks: ${pct100}% over${momentum ? ' • Momentum' : ''}`,
        steps: [
          `Open Deriv.com → Trader`,
          `Select instrument: ${_friendlyName(symbol)}`,
          `Trade type: Digits → Over/Under`,
          `Prediction: Over 4  (digit must be 5, 6, 7, 8, or 9)`,
          `Duration: 5 ticks`,
          `Enter stake amount`,
          `Click BUY — you have 30 seconds!`,
        ],
        duration: 5,
        overRate: overRate50,
        timestamp: now,
      });
    }

    if (overRate50 < 0.40) {
      const underRate50  = 1 - overRate50;
      const underRate100 = 1 - overRate100;
      const score = Math.min((0.5 - overRate50) * 3.5, 1.0);
      const momentum = overRate10 < 0.35;

      candidates.push({
        id: `${symbol}-LHF-UNDER`,
        symbol,
        strategy: 'UNDER',
        barrier: 4,
        score: momentum ? Math.min(score + 0.1, 1) : score,
        title: overRate50 < 0.32 ? 'Strong UNDER trend' : 'UNDER bias detected',
        simpleReason: `${Math.round(underRate50 * 100)}% of the last 50 ticks ended below 5 (digits 0-4).${momentum ? ` Last 10 ticks: ${Math.round((1-overRate10)*100)}% under — momentum confirmed!` : ''}`,
        statsLine: `Last 50 ticks: ${Math.round(underRate50*100)}% under • Last 100 ticks: ${Math.round(underRate100*100)}% under${momentum ? ' • Momentum' : ''}`,
        steps: [
          `Open Deriv.com → Trader`,
          `Select instrument: ${_friendlyName(symbol)}`,
          `Trade type: Digits → Over/Under`,
          `Prediction: Under 5  (digit must be 0, 1, 2, 3, or 4)`,
          `Duration: 5 ticks`,
          `Enter stake amount`,
          `Click BUY — you have 30 seconds!`,
        ],
        duration: 5,
        overRate: overRate50,
        timestamp: now,
      });
    }

    // === EVEN/ODD: parity bias ===
    const last50e  = digits.slice(-50);
    const last100e = digits.slice(-100);
    const last10e  = digits.slice(-10);

    const evenRate50  = last50e.length  ? last50e.filter(d => d % 2 === 0).length / last50e.length   : 0.5;
    const evenRate100 = last100e.length ? last100e.filter(d => d % 2 === 0).length / last100e.length : 0.5;
    const evenRate10  = last10e.length  ? last10e.filter(d => d % 2 === 0).length / last10e.length   : 0.5;

    if (evenRate50 > 0.62) {
      const score = Math.min((evenRate50 - 0.5) * 5, 1.0);
      const momentum = evenRate10 > 0.65;
      candidates.push({
        id: `${symbol}-LHF-EVEN`,
        symbol,
        strategy: 'EVEN',
        score: momentum ? Math.min(score + 0.1, 1) : score,
        title: evenRate50 > 0.70 ? 'Strong EVEN bias' : 'EVEN parity bias',
        simpleReason: `${Math.round(evenRate50*100)}% of last 50 digits were even (0,2,4,6,8 vs expected 50%).${momentum ? ` Last 10 ticks: ${Math.round(evenRate10*100)}% even — momentum confirmed!` : ''}`,
        statsLine: `Last 50: ${Math.round(evenRate50*100)}% even • Last 100: ${Math.round(evenRate100*100)}% even${momentum ? ' • Momentum' : ''}`,
        steps: [
          `Open Deriv.com → Trader`,
          `Select instrument: ${_friendlyName(symbol)}`,
          `Trade type: Digits → Even/Odd`,
          `Prediction: Even (digit ends in 0, 2, 4, 6 or 8)`,
          `Duration: 1 tick`,
          `Enter stake amount`,
          `Click BUY`,
        ],
        duration: 1,
        timestamp: now,
      });
    }

    if (evenRate50 < 0.38) {
      const oddRate50  = 1 - evenRate50;
      const oddRate100 = 1 - evenRate100;
      const score = Math.min((0.5 - evenRate50) * 5, 1.0);
      const momentum = evenRate10 < 0.35;
      candidates.push({
        id: `${symbol}-LHF-ODD`,
        symbol,
        strategy: 'ODD',
        score: momentum ? Math.min(score + 0.1, 1) : score,
        title: oddRate50 > 0.70 ? 'Strong ODD bias' : 'ODD parity bias',
        simpleReason: `${Math.round(oddRate50*100)}% of last 50 digits were odd (1,3,5,7,9 vs expected 50%).${momentum ? ` Last 10 ticks: ${Math.round((1-evenRate10)*100)}% odd — momentum confirmed!` : ''}`,
        statsLine: `Last 50: ${Math.round(oddRate50*100)}% odd • Last 100: ${Math.round(oddRate100*100)}% odd${momentum ? ' • Momentum' : ''}`,
        steps: [
          `Open Deriv.com → Trader`,
          `Select instrument: ${_friendlyName(symbol)}`,
          `Trade type: Digits → Even/Odd`,
          `Prediction: Odd (digit ends in 1, 3, 5, 7 or 9)`,
          `Duration: 1 tick`,
          `Enter stake amount`,
          `Click BUY`,
        ],
        duration: 1,
        timestamp: now,
      });
    }

    return candidates
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
  }

  // ── Outcome tracking ─────────────────────────────────────────────────────────

  registerOutcome(signal, currentTickCount) {
    this._pending = this._pending.filter((p) => p.signalId !== signal.id);
    this._pending.push({
      signalId: signal.id,
      symbol: signal.symbol,
      strategy: signal.strategy,
      digit: signal.digit,
      barrier: signal.barrier,
      resolveAt: currentTickCount + signal.recommendedTicks,
    });
  }

  _resolveOutcomes(symbol, digit, currentTickCount) {
    const resolved = [];
    const remaining = [];

    for (const p of this._pending) {
      if (p.symbol === symbol && currentTickCount >= p.resolveAt) {
        let won = false;
        if (p.strategy === 'MATCHES') won = digit === p.digit;
        else if (p.strategy === 'DIFFERS') won = digit !== p.digit;
        else if (p.strategy === 'OVER')    won = digit > (p.barrier ?? 4);
        else if (p.strategy === 'UNDER')   won = digit <= (p.barrier ?? 4);
        else if (p.strategy === 'EVEN')    won = digit % 2 === 0;
        else if (p.strategy === 'ODD')     won = digit % 2 !== 0;
        resolved.push({ signalId: p.signalId, won, actualDigit: digit });
      } else {
        remaining.push(p);
      }
    }

    this._pending = remaining;
    return resolved;
  }

  // ── Scoring ──────────────────────────────────────────────────────────────────

  _scoreMatches(digits, targetDigit) {
    const window100 = digits.slice(-100);
    const lastDigit = digits[digits.length - 1];

    let streak = 0;
    for (let i = digits.length - 1; i >= 0; i--) {
      if (digits[i] === targetDigit) break;
      streak++;
    }
    const streakScore = Math.min(streak / 15, 1);

    const freq = window100.filter((d) => d === targetDigit).length / window100.length;
    const freqScore = Math.min(Math.max(0.10 - freq, 0) / 0.05, 1);

    const transProb  = this._transitionProb(digits, lastDigit, targetDigit);
    const transScore = Math.min(Math.max(transProb - 0.08, 0) / 0.14, 1);

    const patternScore = this._patternScore(digits, targetDigit);

    const confidence = 0.35 * streakScore + 0.25 * freqScore + 0.25 * transScore + 0.15 * patternScore;

    let recommendedTicks = 1;
    if (confidence >= 0.85) recommendedTicks = 5;
    if (confidence >= 0.92) recommendedTicks = 10;

    return {
      confidence,
      recommendedTicks,
      suggestedEntry: streak >= 10 ? 'Next tick' : `Wait ${Math.max(10 - streak, 1)} ticks`,
      breakdown: {
        streak:     { value: `${streak} ticks absent`,           score: streakScore,   label: 'Streak pressure' },
        frequency:  { value: `${(freq * 100).toFixed(1)}%`,      score: freqScore,     label: 'Frequency deficit' },
        transition: { value: `${(transProb * 100).toFixed(1)}%`, score: transScore,    label: 'Transition probability' },
        pattern:    { value: patternScore.toFixed(2),             score: patternScore,  label: 'Pattern strength' },
      },
    };
  }

  _scoreDiffers(digits, targetDigit) {
    const window100 = digits.slice(-100);
    const lastDigit = digits[digits.length - 1];

    const freq = window100.filter((d) => d === targetDigit).length / window100.length;
    const freqScore = Math.min(Math.max(freq - 0.10, 0) / 0.08, 1);

    const transProb  = this._transitionProb(digits, lastDigit, targetDigit);
    const avoidScore = Math.max(1 - transProb * 8, 0);

    let streak = 0;
    for (let i = digits.length - 1; i >= 0; i--) {
      if (digits[i] === targetDigit) break;
      streak++;
    }
    const streakBonus = Math.min(streak / 8, 1);

    return {
      confidence: 0.30 * freqScore + 0.40 * avoidScore + 0.30 * streakBonus,
      recommendedTicks: 1,
      suggestedEntry: 'Next tick',
      breakdown: {
        frequency:  { value: `${(freq * 100).toFixed(1)}%`,            score: freqScore,   label: 'Frequency excess' },
        avoidance:  { value: `${((1-transProb)*100).toFixed(1)}%`,      score: avoidScore,  label: 'Avoidance probability' },
        streak:     { value: `${streak} ticks since`,                   score: streakBonus, label: 'Last-seen distance' },
      },
    };
  }

  _scoreOverUnder(digits, barrier, direction) {
    if (digits.length < 50) return { confidence: 0 };

    const w50  = digits.slice(-50);
    const w500 = digits.slice(-Math.min(500, digits.length));

    const rate50  = w50.filter((d) => d > barrier).length / 50;
    const rate500 = w500.filter((d) => d > barrier).length / w500.length;
    const momentum = rate50 - rate500;

    let deviation, momScore;
    if (direction === 'OVER') {
      deviation = Math.max(rate50 - 0.5, 0);
      momScore  = Math.max(momentum, 0);
    } else {
      deviation = Math.max(0.5 - rate50, 0);
      momScore  = Math.max(-momentum, 0);
    }

    if (deviation < 0.08) return { confidence: 0 };

    const deviationScore = Math.min(deviation / 0.15, 1);
    const ms = Math.min(momScore / 0.10, 1);
    const confidence = 0.65 * deviationScore + 0.35 * ms;

    return {
      confidence,
      recommendedTicks: 5,
      suggestedEntry: 'Next tick',
      breakdown: {
        rate50:   { value: `${(rate50*100).toFixed(1)}%`,  score: deviationScore,       label: `Last 50 ${direction.toLowerCase()} rate` },
        rate500:  { value: `${(rate500*100).toFixed(1)}%`, score: deviationScore * 0.5, label: `Last 500 ${direction.toLowerCase()} rate` },
        momentum: { value: momentum >= 0 ? `+${(momentum*100).toFixed(1)}%` : `${(momentum*100).toFixed(1)}%`, score: ms, label: 'Momentum' },
      },
    };
  }

  _scoreEvenOdd(digits, direction) {
    if (digits.length < 50) return { confidence: 0 };

    const w50  = digits.slice(-50);
    const w500 = digits.slice(-Math.min(500, digits.length));

    const evenRate50  = w50.filter(d => d % 2 === 0).length / 50;
    const evenRate500 = w500.filter(d => d % 2 === 0).length / w500.length;
    const targetRate50 = direction === 'EVEN' ? evenRate50 : 1 - evenRate50;
    const targetRate500 = direction === 'EVEN' ? evenRate500 : 1 - evenRate500;
    const momentum = targetRate50 - targetRate500;

    const deviation = Math.max(targetRate50 - 0.5, 0);
    if (deviation < 0.08) return { confidence: 0 };

    const deviationScore = Math.min(deviation / 0.15, 1);
    const ms = Math.min(Math.max(momentum, 0) / 0.10, 1);
    const confidence = 0.65 * deviationScore + 0.35 * ms;

    const pct50  = Math.round(targetRate50  * 100);
    const pct500 = Math.round(targetRate500 * 100);

    return {
      confidence,
      recommendedTicks: 5,
      suggestedEntry: 'Next tick',
      breakdown: {
        rate50:   { value: `${pct50}%`,  score: deviationScore,       label: `Last 50 ${direction.toLowerCase()} rate` },
        rate500:  { value: `${pct500}%`, score: deviationScore * 0.5, label: `Last 500 ${direction.toLowerCase()} rate` },
        momentum: { value: momentum >= 0 ? `+${(momentum*100).toFixed(1)}%` : `${(momentum*100).toFixed(1)}%`, score: ms, label: 'Momentum' },
      },
    };
  }

  _transitionProb(digits, fromDigit, toDigit) {
    const counts = {};
    for (let i = 0; i < digits.length - 1; i++) {
      const f = digits[i], t = digits[i + 1];
      if (!counts[f]) counts[f] = {};
      counts[f][t] = (counts[f][t] || 0) + 1;
    }
    if (!counts[fromDigit]) return 0.1;
    const total = Object.values(counts[fromDigit]).reduce((a, b) => a + b, 0);
    return (counts[fromDigit][toDigit] || 0) / total;
  }

  _patternScore(digits, targetDigit) {
    const recent = digits.slice(-20);
    let hits = 0;
    for (let stride = 2; stride <= 5; stride++) {
      for (let i = recent.length - stride; i >= 0; i -= stride) {
        if (recent[i] === targetDigit) hits++;
      }
    }
    return Math.min(hits / 8, 1);
  }

  getBuffer(symbol) { return this.buffers[symbol] || null; }

  getEvenOddStats(symbol) {
    const buffer = this.buffers[symbol];
    if (!buffer || buffer.size < 30) return null;

    const digits   = buffer.digits;
    const last100  = digits.slice(-Math.min(100, digits.length));
    const last20   = digits.slice(-Math.min(20,  digits.length));
    const last200  = digits.slice(-Math.min(200, digits.length));

    const evenRate100 = last100.filter(d => d % 2 === 0).length / last100.length;
    const evenRate20  = last20.filter(d  => d % 2 === 0).length / last20.length;
    const evenRate200 = last200.filter(d => d % 2 === 0).length / last200.length;

    const dominating = evenRate100 >= 0.55 ? 'EVEN' : evenRate100 <= 0.45 ? 'ODD' : null;

    const dominantRate100 = dominating === 'EVEN' ? evenRate100 : dominating === 'ODD' ? 1 - evenRate100 : 0.5;
    const dominantRate20  = dominating === 'EVEN' ? evenRate20  : dominating === 'ODD' ? 1 - evenRate20  : 0.5;
    const trendDelta  = dominantRate20 - dominantRate100;
    const trending    = trendDelta > 0.05;

    // Consecutive digits of the non-dominating side from the tail
    let consecutiveOpposite = 0;
    if (dominating) {
      for (let i = digits.length - 1; i >= 0; i--) {
        const isEven    = digits[i] % 2 === 0;
        const isOpp     = dominating === 'EVEN' ? !isEven : isEven;
        if (isOpp) consecutiveOpposite++;
        else break;
      }
    }

    return {
      symbol,
      evenPct:  +((evenRate100 * 100).toFixed(1)),
      oddPct:   +((( 1 - evenRate100) * 100).toFixed(1)),
      dominating,
      strength:  +(dominantRate100 * 100).toFixed(1),
      trending,
      trendDelta: +(trendDelta * 100).toFixed(1),
      baseline:  +(evenRate200 * 100).toFixed(1),
      consecutiveOpposite,
      ready:  !!dominating && consecutiveOpposite >= 3,
      lastDigit: digits[digits.length - 1],
      sampleSize: last100.length,
      tickCount: buffer.size,
    };
  }
}

function _friendlyName(symbol) {
  const map = {
    'R_10': 'Volatility 10 Index',   'R_25': 'Volatility 25 Index',
    'R_50': 'Volatility 50 Index',   'R_75': 'Volatility 75 Index',
    'R_100': 'Volatility 100 Index',
    '1HZ10V': 'Volatility 10 (1s)',  '1HZ25V': 'Volatility 25 (1s)',
    '1HZ50V': 'Volatility 50 (1s)',  '1HZ75V': 'Volatility 75 (1s)',
    '1HZ100V': 'Volatility 100 (1s)',
  };
  return map[symbol] || symbol;
}

module.exports = { AnalysisEngine, extractLastDigit, chiSquaredVsUniform };
