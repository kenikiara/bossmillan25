// Candle buffer — rolling OHLC store per symbol per granularity.
//
// Multipliers and accumulators trade on price action over time, not on the
// last digit. This buffer is the data foundation for the multiplier engine.
// Each candle has { epoch, open, high, low, close }. Buffers are populated
// from Deriv's ticks_history (style: candles) at startup and kept fresh by
// the streaming `ohlc` subscription.

class CandleBuffer {
  constructor(maxSize = 500) {
    this.candles = []; // append-only, oldest first
    this.maxSize = maxSize;
  }

  push(candle) {
    if (!candle || candle.epoch == null) return;
    // De-dupe: if last candle has same epoch, replace (live updates)
    const last = this.candles[this.candles.length - 1];
    if (last && last.epoch === candle.epoch) {
      this.candles[this.candles.length - 1] = candle;
    } else {
      this.candles.push(candle);
      while (this.candles.length > this.maxSize) this.candles.shift();
    }
  }

  pushMany(candles) {
    if (!Array.isArray(candles)) return;
    for (const c of candles) this.push(c);
  }

  get size() { return this.candles.length; }
  get last() { return this.candles[this.candles.length - 1] || null; }

  closes() { return this.candles.map(c => Number(c.close)); }
  highs()  { return this.candles.map(c => Number(c.high));  }
  lows()   { return this.candles.map(c => Number(c.low));   }
  opens()  { return this.candles.map(c => Number(c.open));  }

  // Last N closes (most recent at end). Returns [] if not enough data.
  recentCloses(n) {
    if (this.candles.length < n) return [];
    return this.closes().slice(-n);
  }
}

// Per-symbol, per-granularity registry. Granularity in seconds (60, 300, ...).
const buffers = {}; // `${symbol}_${granularity}` → CandleBuffer

function getBuffer(symbol, granularity = 60, maxSize = 500) {
  const key = `${symbol}_${granularity}`;
  if (!buffers[key]) buffers[key] = new CandleBuffer(maxSize);
  return buffers[key];
}

function listBuffers() {
  return Object.keys(buffers);
}

module.exports = { CandleBuffer, getBuffer, listBuffers };
