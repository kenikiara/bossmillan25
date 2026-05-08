const fs = require('fs');
const path = require('path');
const { calibrateOrRaw, isCalibrated } = require('./calibration');
const { halfKellyStake, planBStake, clampStake } = require('./positionSizing');
const { regimeScore } = require('./regimeDetector');
const { validateSignal } = require('./signalValidator');

const SIGNALS_DIR = path.join(__dirname, '..', 'data', 'signals');
const TRADES_DIR  = path.join(__dirname, '..', 'data', 'trades');

// Plan thresholds
const PLAN_A = {
  minCalibratedWinRate: 0.58,
  maxActiveTrades: 3,
  dailyLossLimitPct: 0.05,
  consecutiveLossLimit: 3,
  payout: 0.95,
};

const PLAN_B = {
  minCalibratedWinRate: 0.65,
  maxActiveTrades: 1,
  dailyLossLimitPct: 0.08,
  consecutiveLossLimit: 2,
  cooldownMs: 60 * 60 * 1000, // 1 hour after 2 consecutive losses
  minHoldMs: 5 * 60 * 1000,   // 5 minutes between trades
  payout: 0.95,
};

class AutoTrader {
  constructor(derivClient) {
    this.deriv = derivClient;
    this.running = false;
    this.mode = 'manual'; // 'manual' | 'planA' | 'planB'
    this.config = {
      stake: 1,
      maxRuns: 10,
      stopLoss: 0,
      takeProfit: 0,
      minScore: 0.70,
      consecutiveLossLimit: 3,
      strategies: ['MATCHES', 'DIFFERS', 'OVER', 'UNDER', 'EVEN', 'ODD'],
    };
    this.session = {
      runs: 0, wins: 0, losses: 0, pnl: 0,
      consecutiveLosses: 0, trades: [],
      startingBankroll: 0,
      dailyLoss: 0,
      lastTradeAt: 0,
      cooldownUntil: 0,
    };
    this.onUpdate = null;
    this._activeTrades = 0; // count of in-flight contracts
    this._engineRef = null; // set by server to access tick buffer for regime detector
  }

  start(config) {
    this.config = { ...this.config, ...config };
    if (!Array.isArray(this.config.strategies) || this.config.strategies.length === 0) {
      this.config.strategies = ['MATCHES', 'DIFFERS', 'OVER', 'UNDER', 'EVEN', 'ODD'];
    }
    this.mode = config.mode || 'manual';
    this.running = true;
    this._activeTrades = 0;
    const balance = this.deriv.accountInfo?.balance ?? 0;

    // Seed today's loss and P&L from persisted trades so plan limits survive restarts
    const todayStats = this._loadTodayStats();

    this.session = {
      runs: 0, wins: 0, losses: 0, pnl: 0,
      consecutiveLosses: 0, trades: [],
      startingBankroll: Number(balance),
      dailyLoss: todayStats.dailyLoss,
      dailyPnl: todayStats.pnl,
      lastTradeAt: 0,
      cooldownUntil: 0,
    };
    console.log(`[AutoTrader] Started mode=${this.mode} dailyLoss=${todayStats.dailyLoss.toFixed(2)} dailyPnl=${todayStats.pnl.toFixed(2)}`);
  }

  stop() {
    this.running = false;
    this._activeTrades = 0;
    console.log('[AutoTrader] Stopped');
  }

  getStatus() {
    return { running: this.running, mode: this.mode, config: this.config, session: this._summary() };
  }

  // Main entry point — called on every LHF signal batch from the server.
  async onLHFSignal(lhfList, symbol) {
    if (!this.running) return;
    if (!this.deriv.authorized) return;

    const signals = (Array.isArray(lhfList) ? lhfList : [lhfList]).filter(Boolean);

    if (this.mode === 'planA') {
      await this._runPlanA(signals, symbol);
    } else if (this.mode === 'planB') {
      await this._runPlanB(signals, symbol);
    } else {
      // Legacy manual-assist mode
      await this._runLegacy(signals);
    }
  }

  // Multiplier signals come one at a time from the candle-driven engine.
  // Same Plan A/B framework — we just hand it a one-element list and the
  // _placeTrade dispatcher routes to placeMultiplier based on signal.product.
  async onMultiplierSignal(signal) {
    if (!this.running) return;
    if (!this.deriv.authorized) return;
    if (!signal) return;
    // Multipliers are gated to Plan A/B only — they're too consequential for
    // legacy manual-assist mode which has no edge gating.
    if (this.mode === 'planA') {
      await this._runPlanA([signal], signal.symbol);
    } else if (this.mode === 'planB') {
      await this._runPlanB([signal], signal.symbol);
    }
  }

  // Accumulator signals — same routing pattern as multipliers.
  async onAccumulatorSignal(signal) {
    if (!this.running) return;
    if (!this.deriv.authorized) return;
    if (!signal) return;
    if (this.mode === 'planA') {
      await this._runPlanA([signal], signal.symbol);
    } else if (this.mode === 'planB') {
      await this._runPlanB([signal], signal.symbol);
    }
  }

  // ── Plan A ───────────────────────────────────────────────────────────────────

  async _runPlanA(signals, symbol) {
    if (this._activeTrades >= PLAN_A.maxActiveTrades) return;
    if (this._isDailyLossHit(PLAN_A.dailyLossLimitPct)) {
      return this._stopWith('daily_loss_limit');
    }
    if (this.session.consecutiveLosses >= PLAN_A.consecutiveLossLimit) {
      return this._stopWith('consecutive_loss_limit');
    }
    if (this.config.maxRuns > 0 && this.session.runs >= this.config.maxRuns) {
      return this._stopWith('max_runs');
    }

    // Filter by strategy preference
    const candidates = signals
      .filter(s => this.config.strategies.includes(s.strategy))
      .sort((a, b) => b.score - a.score);

    for (const sig of candidates) {
      if (this._activeTrades >= PLAN_A.maxActiveTrades) break;

      const calibratedWinRate = calibrateOrRaw(sig.score || sig.confidence || 0, sig.strategy, sig.symbol);
      if (calibratedWinRate < PLAN_A.minCalibratedWinRate) {
        this._logSignal({ symbol, signal: sig, layer1: { passed: false, calibratedWinRate }, executed: false, blockedBy: 'layer1_win_rate' });
        continue;
      }

      const bankroll = this.session.startingBankroll + this.session.pnl;
      const payout = sig.expectedPayout ?? PLAN_A.payout;
      let stake = halfKellyStake(bankroll, calibratedWinRate, payout);
      stake = clampStake(stake, bankroll, { minStake: this.config.stake, maxPct: 0.08 });
      if (stake <= 0) continue;

      this._logSignal({ symbol, signal: sig, layer1: { passed: true, calibratedWinRate }, executed: true });
      await this._placeTrade(sig, stake, calibratedWinRate);
    }
  }

  // ── Plan B ───────────────────────────────────────────────────────────────────

  async _runPlanB(signals, symbol) {
    if (this._activeTrades >= PLAN_B.maxActiveTrades) return;

    const now = Date.now();
    if (now < this.session.cooldownUntil) return; // hourly cooldown active
    if (now - this.session.lastTradeAt < PLAN_B.minHoldMs) return; // 5-min hold
    if (this._isDailyLossHit(PLAN_B.dailyLossLimitPct)) {
      return this._stopWith('daily_loss_limit');
    }
    if (this.config.maxRuns > 0 && this.session.runs >= this.config.maxRuns) {
      return this._stopWith('max_runs');
    }

    const candidates = signals
      .filter(s => this.config.strategies.includes(s.strategy))
      .sort((a, b) => b.score - a.score);

    for (const sig of candidates) {
      if (this._activeTrades >= PLAN_B.maxActiveTrades) break;

      // Layer 1: calibrated win rate gate
      const calibratedWinRate = calibrateOrRaw(sig.score || sig.confidence || 0, sig.strategy, sig.symbol);
      if (calibratedWinRate < PLAN_B.minCalibratedWinRate) {
        this._logSignal({ symbol, signal: sig,
          layer1: { passed: false, calibratedWinRate },
          layer2: null, layer3: null,
          executed: false, blockedBy: 'layer1_win_rate',
        });
        continue;
      }

      // Layer 2: regime detector
      const buffer = this._engineRef?.getBuffer(symbol);
      const regime = buffer ? regimeScore(buffer) : { score: 0, active: false };
      if (!regime.active) {
        this._logSignal({ symbol, signal: sig,
          layer1: { passed: true, calibratedWinRate },
          layer2: { passed: false, ...regime },
          layer3: null,
          executed: false, blockedBy: 'layer2_regime_inactive',
        });
        continue;
      }

      // Layer 3: external signal validator (no-op by default; pluggable)
      const digits = buffer ? buffer.digits : [];
      const validation = await validateSignal({
        symbol,
        recentDigits: digits,
        signal: sig,
        layer1: { calibratedWinRate },
        layer2: regime,
      });

      if (validation.adjustment === -1) {
        this._logSignal({ symbol, signal: sig,
          layer1: { passed: true, calibratedWinRate },
          layer2: { passed: true, ...regime },
          layer3: { passed: false, ...validation },
          executed: false, blockedBy: 'layer3_validator_rejected',
        });
        continue;
      }

      const bankroll = this.session.startingBankroll + this.session.pnl;
      const payout = sig.expectedPayout ?? PLAN_B.payout;
      let stake = planBStake(bankroll, calibratedWinRate, regime.score, validation.adjustment, payout);
      stake = clampStake(stake, bankroll, { minStake: this.config.stake, maxPct: 0.08 });
      if (stake <= 0) continue;

      this._logSignal({ symbol, signal: sig,
        layer1: { passed: true, calibratedWinRate },
        layer2: { passed: true, ...regime },
        layer3: { passed: true, ...validation },
        executed: true,
      });

      this.session.lastTradeAt = Date.now();
      await this._placeTrade(sig, stake, calibratedWinRate);
    }
  }

  // ── Legacy mode (original behaviour, unchanged) ───────────────────────────

  async _runLegacy(signals) {
    if (this._activeTrades > 0) return; // legacy uses single-lock behaviour

    const candidates = signals
      .filter(Boolean)
      .filter(s => (s.score ?? s.confidence ?? 0) >= this.config.minScore)
      .filter(s => this.config.strategies.includes(s.strategy))
      .sort((a, b) => b.score - a.score);

    if (candidates.length === 0) return;
    if (this._shouldStop()) return;

    const lhf = candidates[0];
    const stake = this.config.stake;
    await this._placeTrade(lhf, stake, null);
  }

  // ── Shared trade placement ───────────────────────────────────────────────────

  async _placeTrade(sig, stake, calibratedWinRate) {
    this._activeTrades++;
    try {
      const product = sig.product === 'MULTIPLIER' ? 'MULTIPLIER'
                    : sig.product === 'ACCUMULATOR' ? 'ACCUMULATOR'
                    : 'DIGIT';
      const isMultiplier = product === 'MULTIPLIER';
      const isAccumulator = product === 'ACCUMULATOR';
      const currency = this.deriv.accountInfo?.currency || 'USD';

      let result;
      if (isMultiplier) {
        result = await this.deriv.placeMultiplier({
          symbol: sig.symbol,
          direction: sig.strategy === 'MULTUP' ? 'UP' : 'DOWN',
          stake,
          multiplier: sig.suggestedMultiplier,
          currency,
          stopLoss: sig.stopLossPrice,
          takeProfit: sig.takeProfitPrice,
        });
      } else if (isAccumulator) {
        // Accumulator take-profit is in account currency; convert from fraction-of-stake
        const tpUsd = sig.takeProfitFraction != null ? +(stake * sig.takeProfitFraction).toFixed(2) : undefined;
        result = await this.deriv.placeAccumulator({
          symbol: sig.symbol,
          stake,
          growthRate: sig.suggestedGrowthRate,
          currency,
          takeProfit: tpUsd,
        });
      } else {
        result = await this.deriv.placeTrade({
          symbol: sig.symbol,
          strategy: sig.strategy,
          digit: sig.digit,
          barrier: sig.barrier ?? 4,
          stake,
          currency,
          duration: sig.duration || 1,
        });
      }

      const trade = {
        id: result.buy?.contract_id || `local-${Date.now()}`,
        product,
        symbol: sig.symbol,
        strategy: sig.strategy,
        digit: sig.digit,
        barrier: sig.barrier,
        multiplier: sig.suggestedMultiplier,
        growthRate: sig.suggestedGrowthRate,
        stopLossPrice: sig.stopLossPrice,
        takeProfitPrice: sig.takeProfitPrice,
        takeProfitFraction: sig.takeProfitFraction,
        stake,
        signalScore: sig.score ?? sig.confidence ?? 0,
        calibratedWinRate,
        mode: this.mode,
        timestamp: Date.now(),
        status: 'pending',
        profit: null,
      };

      this.session.runs++;
      this.session.trades.push(trade);
      if (this.onUpdate) this.onUpdate({ type: 'trade_placed', trade, session: this._summary() });

      const contractId = result.buy?.contract_id;
      if (contractId) {
        // Settlement watchdog: force-resolve if contract never settles.
        // Digit contracts: tick-based, expect resolution in seconds.
        // Multipliers / Accumulators: settle on TP/SL/knock-out, can take
        // minutes-to-hours; longer ceiling.
        const watchdogMs = (isMultiplier || isAccumulator)
          ? 60 * 60 * 1000              // 1 hour for multipliers + accumulators
          : (sig.duration || 1) * 2 * 1000 + 30_000;
        const watchdog = setTimeout(() => {
          const still = this.session.trades.find(t => t.id === String(contractId) && t.status === 'pending');
          if (still) {
            still.status = 'inconclusive';
            still.profit = 0;
            this._activeTrades = Math.max(0, this._activeTrades - 1);
            console.warn(`[AutoTrader] Watchdog fired for contract ${contractId} — resolved inconclusive`);
            if (this.onUpdate) this.onUpdate({ type: 'trade_result', trade: still, session: this._summary() });
          }
        }, watchdogMs);

        this.deriv.subscribeContract(contractId, (contract) => {
          if (!contract.is_sold) return;
          clearTimeout(watchdog);
          const won = (contract.profit || 0) > 0;
          trade.status = won ? 'won' : 'lost';
          trade.profit = +(contract.profit || 0).toFixed(2);
          trade.payout = +(contract.payout || 0).toFixed(2);

          this.session.pnl = +(this.session.pnl + trade.profit).toFixed(2);
          if (won) {
            this.session.wins++;
            this.session.consecutiveLosses = 0;
            this.session.dailyLoss = Math.max(0, this.session.dailyLoss - trade.profit);
          } else {
            this.session.losses++;
            this.session.consecutiveLosses++;
            this.session.dailyLoss = +(this.session.dailyLoss + stake).toFixed(2);
          }

          this._activeTrades = Math.max(0, this._activeTrades - 1);

          // Plan B consecutive loss cooldown
          if (this.mode === 'planB' && this.session.consecutiveLosses >= PLAN_B.consecutiveLossLimit) {
            this.session.cooldownUntil = Date.now() + PLAN_B.cooldownMs;
            console.log(`[AutoTrader] Plan B cooldown active for 1 hour`);
          }

          this._persistTrade(trade);
          if (this.onUpdate) this.onUpdate({ type: 'trade_result', trade, session: this._summary() });

          if (this._shouldStop()) {
            const reason =
              this._isDailyLossHit(this.mode === 'planB' ? PLAN_B.dailyLossLimitPct : PLAN_A.dailyLossLimitPct) ? 'daily_loss_limit' :
              this.session.consecutiveLosses >= (this.mode === 'planB' ? PLAN_B.consecutiveLossLimit : this.config.consecutiveLossLimit) ? 'consecutive_loss_limit' :
              this.config.maxRuns > 0 && this.session.runs >= this.config.maxRuns ? 'max_runs' :
              this.config.stopLoss > 0 && this.session.pnl <= -this.config.stopLoss ? 'stop_loss' : 'take_profit';
            this._stopWith(reason);
          }
        });
      } else {
        this._activeTrades = Math.max(0, this._activeTrades - 1);
      }
    } catch (err) {
      this._activeTrades = Math.max(0, this._activeTrades - 1);
      console.error('[AutoTrader] Trade error:', err.message);
      if (this.onUpdate) this.onUpdate({ type: 'error', error: err.message, session: this._summary() });
    }
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  _isDailyLossHit(limitPct) {
    if (!limitPct || !this.session.startingBankroll) return false;
    return this.session.dailyLoss >= this.session.startingBankroll * limitPct;
  }

  _shouldStop() {
    if (!this.running) return true;
    if (this.config.maxRuns > 0 && this.session.runs >= this.config.maxRuns) return true;
    if (this.config.stopLoss > 0 && this.session.pnl <= -this.config.stopLoss) return true;
    if (this.config.takeProfit > 0 && this.session.pnl >= this.config.takeProfit) return true;
    if (this.mode === 'planA' && this._isDailyLossHit(PLAN_A.dailyLossLimitPct)) return true;
    if (this.mode === 'planA' && this.session.consecutiveLosses >= PLAN_A.consecutiveLossLimit) return true;
    if (this.mode === 'planB' && this._isDailyLossHit(PLAN_B.dailyLossLimitPct)) return true;
    if (this.mode === 'manual' && this.config.consecutiveLossLimit > 0 &&
        this.session.consecutiveLosses >= this.config.consecutiveLossLimit) return true;
    return false;
  }

  _stopWith(reason) {
    this.running = false;
    this._activeTrades = 0;
    console.log(`[AutoTrader] Auto-stopped: ${reason}`);
    if (this.onUpdate) this.onUpdate({ type: 'stopped', reason, session: this._summary() });
  }

  _summary() {
    const { runs, wins, losses, pnl, consecutiveLosses, startingBankroll, dailyLoss, dailyPnl, cooldownUntil } = this.session;
    return {
      runs, wins, losses, pnl, consecutiveLosses,
      winRate: runs > 0 ? +(wins / runs * 100).toFixed(1) : 0,
      startingBankroll,
      dailyLoss: +dailyLoss.toFixed(2),
      dailyPnl: +((dailyPnl ?? 0) + pnl).toFixed(2),
      cooldownUntil: cooldownUntil > Date.now() ? cooldownUntil : 0,
      activeTrades: this._activeTrades,
    };
  }

  // Read today's settled trades from disk and return { dailyLoss, pnl }
  _loadTodayStats() {
    const stats = { dailyLoss: 0, pnl: 0 };
    try {
      const date = new Date().toISOString().slice(0, 10);
      const file = path.join(TRADES_DIR, `${date}.jsonl`);
      if (!fs.existsSync(file)) return stats;
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const t = JSON.parse(line);
          if (t.status === 'won' || t.status === 'lost') {
            const profit = t.profit ?? 0;
            stats.pnl = +(stats.pnl + profit).toFixed(2);
            if (profit < 0) stats.dailyLoss = +(stats.dailyLoss + Math.abs(profit)).toFixed(2);
          }
        } catch (_) {}
      }
    } catch (_) {}
    return stats;
  }

  _logSignal(entry) {
    try {
      const date = new Date().toISOString().slice(0, 10);
      const dir = SIGNALS_DIR;
      fs.mkdirSync(dir, { recursive: true });
      const line = JSON.stringify({ timestamp: Date.now(), ...entry }) + '\n';
      fs.appendFileSync(path.join(dir, `${date}.jsonl`), line);
    } catch (err) {
      console.error('[AutoTrader] Signal log error:', err.message);
    }
  }

  _persistTrade(trade) {
    try {
      const date = new Date().toISOString().slice(0, 10);
      fs.mkdirSync(TRADES_DIR, { recursive: true });
      const line = JSON.stringify(trade) + '\n';
      fs.appendFileSync(path.join(TRADES_DIR, `${date}.jsonl`), line);
    } catch (err) {
      console.error('[AutoTrader] Trade persist error:', err.message);
    }
  }
}

module.exports = AutoTrader;
