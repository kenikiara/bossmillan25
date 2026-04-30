class AutoTrader {
  constructor(derivClient) {
    this.deriv = derivClient;
    this.running = false;
    this.config = {
      stake: 1,
      maxRuns: 10,
      stopLoss: 0,
      takeProfit: 0,
      minScore: 0.70,
      consecutiveLossLimit: 3,
      strategies: ['MATCHES', 'DIFFERS', 'OVER', 'UNDER'],
    };
    this.session = { runs: 0, wins: 0, losses: 0, pnl: 0, consecutiveLosses: 0, trades: [] };
    this.onUpdate = null;
    this._lock = false;
  }

  start(config) {
    this.config = { ...this.config, ...config };
    if (!Array.isArray(this.config.strategies) || this.config.strategies.length === 0) {
      this.config.strategies = ['MATCHES', 'DIFFERS', 'OVER', 'UNDER'];
    }
    this.running = true;
    this._lock = false;
    this.session = { runs: 0, wins: 0, losses: 0, pnl: 0, consecutiveLosses: 0, trades: [] };
    console.log('[AutoTrader] Started', JSON.stringify(this.config));
  }

  stop() {
    this.running = false;
    this._lock = false;
    console.log('[AutoTrader] Stopped');
  }

  getStatus() {
    return { running: this.running, config: this.config, session: this._summary() };
  }

  async onLHFSignal(lhfList) {
    if (!this.running || this._lock) return;
    if (!this.deriv.authorized) return;
    if (this._shouldStop()) return;

    // Filter by strategy preference and min score
    const candidates = (Array.isArray(lhfList) ? lhfList : [lhfList])
      .filter(Boolean)
      .filter(s => s.score >= this.config.minScore)
      .filter(s => this.config.strategies.includes(s.strategy))
      .sort((a, b) => b.score - a.score);

    if (candidates.length === 0) return;
    const lhf = candidates[0];

    this._lock = true;
    try {
      const result = await this.deriv.placeTrade({
        symbol: lhf.symbol,
        strategy: lhf.strategy,
        digit: lhf.digit,
        barrier: lhf.barrier ?? 4,
        stake: this.config.stake,
        currency: this.deriv.accountInfo?.currency || 'USD',
        duration: lhf.duration || 1,
      });

      const trade = {
        id: result.buy?.contract_id || `local-${Date.now()}`,
        symbol: lhf.symbol,
        strategy: lhf.strategy,
        digit: lhf.digit,
        barrier: lhf.barrier,
        stake: this.config.stake,
        signalScore: lhf.score,
        timestamp: Date.now(),
        status: 'pending',
        profit: null,
      };

      this.session.runs++;
      this.session.trades.push(trade);
      if (this.onUpdate) this.onUpdate({ type: 'trade_placed', trade, session: this._summary() });

      if (result.buy?.contract_id) {
        this.deriv.subscribeContract(result.buy.contract_id, (contract) => {
          if (!contract.is_sold) return;
          const won = (contract.profit || 0) > 0;
          trade.status = won ? 'won' : 'lost';
          trade.profit = +(contract.profit || 0).toFixed(2);
          trade.payout = +(contract.payout || 0).toFixed(2);
          this.session.pnl = +(this.session.pnl + trade.profit).toFixed(2);
          if (won) { this.session.wins++; this.session.consecutiveLosses = 0; }
          else     { this.session.losses++; this.session.consecutiveLosses++; }
          this._lock = false;
          if (this.onUpdate) this.onUpdate({ type: 'trade_result', trade, session: this._summary() });
          if (this._shouldStop()) {
            const reason =
              this.session.consecutiveLosses >= this.config.consecutiveLossLimit ? 'consecutive_loss_limit' :
              this.config.maxRuns > 0 && this.session.runs >= this.config.maxRuns ? 'max_runs' :
              this.config.stopLoss > 0 && this.session.pnl <= -this.config.stopLoss ? 'stop_loss' : 'take_profit';
            this._stopWith(reason);
          }
        });
      } else {
        this._lock = false;
      }
    } catch (err) {
      this._lock = false;
      console.error('[AutoTrader] Trade error:', err.message);
      if (this.onUpdate) this.onUpdate({ type: 'error', error: err.message, session: this._summary() });
    }
  }

  _shouldStop() {
    if (!this.running) return true;
    if (this.config.maxRuns > 0 && this.session.runs >= this.config.maxRuns) return true;
    if (this.config.stopLoss > 0 && this.session.pnl <= -this.config.stopLoss) return true;
    if (this.config.takeProfit > 0 && this.session.pnl >= this.config.takeProfit) return true;
    if (this.config.consecutiveLossLimit > 0 && this.session.consecutiveLosses >= this.config.consecutiveLossLimit) return true;
    return false;
  }

  _stopWith(reason) {
    this.running = false;
    this._lock = false;
    console.log(`[AutoTrader] Auto-stopped: ${reason}`);
    if (this.onUpdate) this.onUpdate({ type: 'stopped', reason, session: this._summary() });
  }

  _summary() {
    const { runs, wins, losses, pnl, consecutiveLosses } = this.session;
    return { runs, wins, losses, pnl, consecutiveLosses, winRate: runs > 0 ? +(wins / runs * 100).toFixed(1) : 0 };
  }
}

module.exports = AutoTrader;
