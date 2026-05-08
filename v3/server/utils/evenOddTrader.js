// Even/Odd Trader
//
// Entry rule: dominant parity (EVEN or ODD ≥ 55% of last 100 ticks) + 3 or
// more consecutive opposite-parity digits have appeared + the current digit
// is the first digit of the dominant parity (the reversal tick) → place a
// 1-tick DIGITEVEN or DIGITODD trade for the *next* tick.
//
// Stop rule: 2 consecutive losses → auto-stop for the session.

const fs   = require('fs');
const path = require('path');
const TRADES_DIR = path.join(__dirname, '..', 'data', 'trades');

class EvenOddTrader {
  constructor(derivClient) {
    this.deriv    = derivClient;
    this.running  = false;
    this.config   = { stake: 1, maxConsecutiveLosses: 2 };
    this._states  = {};   // symbol -> { waitingForEntry, pendingTrade, lastDominating }
    this._activeTrades = 0;
    this.session  = { trades: 0, wins: 0, losses: 0, pnl: 0, consecutiveLosses: 0 };
    this.onUpdate = null;
  }

  start(config = {}) {
    this.config = { stake: 1, maxConsecutiveLosses: 2, ...config };
    this._states = {};
    this._activeTrades = 0;
    this.session = { trades: 0, wins: 0, losses: 0, pnl: 0, consecutiveLosses: 0 };
    this.running = true;
    console.log('[EO Trader] Started', JSON.stringify(this.config));
    this._emit('started');
  }

  stop(reason = 'manual') {
    this.running = false;
    console.log('[EO Trader] Stopped:', reason);
    this._emit('stopped', { reason });
  }

  getStatus() {
    return { running: this.running, config: { ...this.config }, session: { ...this.session } };
  }

  async onTick(symbol, digit, stats) {
    if (!this.running) return;
    if (!this.deriv.authorized) return;
    if (!stats || !stats.dominating) return;

    if (this.session.consecutiveLosses >= this.config.maxConsecutiveLosses) {
      this.stop('max_consecutive_losses');
      return;
    }

    if (!this._states[symbol]) {
      this._states[symbol] = { waitingForEntry: false, pendingTrade: false, lastDominating: null };
    }
    const state = this._states[symbol];

    // Reset arm when the dominating side flips
    if (state.lastDominating !== stats.dominating) {
      state.waitingForEntry = false;
      state.lastDominating  = stats.dominating;
    }

    // Arm: 3+ consecutive opposite digits observed
    if (stats.consecutiveOpposite >= 3) {
      state.waitingForEntry = true;
    }

    // Fire: armed + current digit is first digit matching the dominant side
    const isEven = digit % 2 === 0;
    const matchesDom = (stats.dominating === 'EVEN' && isEven) || (stats.dominating === 'ODD' && !isEven);

    if (state.waitingForEntry && matchesDom && !state.pendingTrade && this._activeTrades === 0) {
      state.waitingForEntry = false;
      state.pendingTrade    = true;
      this._activeTrades++;

      this._placeEOTrade(symbol, stats.dominating).finally(() => {
        state.pendingTrade = false;
        this._activeTrades = Math.max(0, this._activeTrades - 1);
      });
    }
  }

  async _placeEOTrade(symbol, strategy) {
    const stake    = this.config.stake;
    const currency = this.deriv.accountInfo?.currency || 'USD';

    let result;
    try {
      result = await this.deriv.placeTrade({ symbol, strategy, stake, currency, duration: 1 });
    } catch (err) {
      console.error('[EO Trader] placeTrade error:', err.message);
      return;
    }

    const trade = {
      id:        result.buy?.contract_id || `eo-${Date.now()}`,
      symbol,
      strategy,
      stake,
      timestamp: Date.now(),
      status:    'pending',
      profit:    null,
    };

    this.session.trades++;
    this._emit('trade_placed', { trade });

    const contractId = result.buy?.contract_id;
    if (!contractId) {
      trade.status = 'inconclusive';
      trade.profit = 0;
      this._emit('trade_result', { trade });
      return;
    }

    const watchdog = setTimeout(() => {
      trade.status = 'inconclusive';
      trade.profit = 0;
      this._activeTrades = Math.max(0, this._activeTrades - 1);
      this._emit('trade_result', { trade });
    }, 30_000);

    this.deriv.subscribeContract(contractId, (contract) => {
      if (!contract.is_sold) return;
      clearTimeout(watchdog);

      const won = (contract.profit || 0) > 0;
      trade.status = won ? 'won' : 'lost';
      trade.profit = +(contract.profit || 0).toFixed(2);
      trade.payout = +(contract.payout  || 0).toFixed(2);

      this.session.pnl = +(this.session.pnl + trade.profit).toFixed(2);
      if (won) {
        this.session.wins++;
        this.session.consecutiveLosses = 0;
      } else {
        this.session.losses++;
        this.session.consecutiveLosses++;
      }

      this._persistTrade(trade);
      this._emit('trade_result', { trade });

      if (this.session.consecutiveLosses >= this.config.maxConsecutiveLosses) {
        this.stop('max_consecutive_losses');
      }
    });
  }

  _persistTrade(trade) {
    try {
      const date = new Date().toISOString().slice(0, 10);
      fs.mkdirSync(TRADES_DIR, { recursive: true });
      fs.appendFileSync(path.join(TRADES_DIR, `${date}.jsonl`), JSON.stringify({ ...trade, mode: 'eo' }) + '\n');
    } catch (err) {
      console.error('[EO Trader] Persist error:', err.message);
    }
  }

  _emit(type, extra = {}) {
    if (this.onUpdate) {
      this.onUpdate({ type, running: this.running, session: { ...this.session }, ...extra });
    }
  }
}

module.exports = EvenOddTrader;
