const WebSocket = require('ws');

const DERIV_WS_URL = 'wss://ws.derivws.com/websockets/v3';

class DerivClient {
  constructor(appId) {
    this.appId = appId;
    this.ws = null;
    this.subscriptions = new Map(); // symbol -> { callback, subscriptionId }
    this.pendingRequests = new Map(); // reqId -> { resolve, reject }
    this._contractCallbacks = new Map(); // contractId -> callback
    this.reqId = 1;
    this.connected = false;
    this.authorized = false;
    this.apiToken = null;
    this.accountInfo = null;
    this._reconnectTimer = null;
    this._reconnecting = false;
    this.onBalance = null; // (balance: number) => void — called on every balance change
  }

  connect() {
    return new Promise((resolve, reject) => {
      const url = `${DERIV_WS_URL}?app_id=${this.appId}`;
      this.ws = new WebSocket(url, {
        headers: { Origin: 'https://app.deriv.com' },
      });

      const onOpen = () => {
        this.connected = true;
        this._reconnecting = false;
        console.log('[Deriv] Connected');
        resolve();
      };

      const onError = (err) => {
        console.error('[Deriv] Connection error:', err.message);
        reject(err);
      };

      this.ws.once('open', onOpen);
      this.ws.once('error', onError);

      this.ws.on('message', (data) => {
        try { this._handleMessage(JSON.parse(data)); }
        catch (e) { console.error('[Deriv] Parse error:', e.message); }
      });

      this.ws.on('close', () => {
        this.connected = false;
        this.authorized = false;
        console.log('[Deriv] Disconnected — reconnecting in 5s');
        this._scheduleReconnect();
      });
    });
  }

  async authorize(token) {
    this.apiToken = token;
    const result = await new Promise((resolve, reject) => {
      const reqId = this._send({ authorize: token });
      this.pendingRequests.set(reqId, { resolve, reject });
    });
    // Subscribe to real-time balance stream so every trade win/loss updates balance instantly
    this._send({ balance: 1, subscribe: 1 });
    return result;
  }

  subscribe(symbol, callback) {
    this.subscriptions.set(symbol, { callback, subscriptionId: null });
    this._send({ ticks: symbol, subscribe: 1 });
  }

  unsubscribe(symbol) {
    const sub = this.subscriptions.get(symbol);
    if (sub && sub.subscriptionId) this._send({ forget: sub.subscriptionId });
    this.subscriptions.delete(symbol);
  }

  // Place a digit trade directly (buy with parameters).
  // Deriv's buy API requires `barrier` (not `prediction`) for digit contracts.
  placeTrade({ symbol, strategy, digit, barrier, stake, currency = 'USD', duration = 1 }) {
    const contractTypeMap = {
      MATCHES: 'DIGITMATCH',
      DIFFERS: 'DIGITDIFF',
      OVER:    'DIGITOVER',
      UNDER:   'DIGITUNDER',
      EVEN:    'DIGITEVEN',
      ODD:     'DIGITODD',
    };
    const contractType = contractTypeMap[strategy];
    if (!contractType) return Promise.reject(new Error(`Unknown strategy: ${strategy}`));

    const params = {
      amount:        Number(stake),
      basis:         'stake',
      contract_type: contractType,
      currency:      currency || 'USD',
      duration:      Number(duration),
      duration_unit: 't',
      symbol,
    };

    // `barrier` is the Deriv API field for digit contracts — NOT `prediction`
    if (strategy === 'MATCHES' || strategy === 'DIFFERS') {
      if (digit != null) params.barrier = Number(digit);
    } else if (strategy === 'OVER') {
      params.barrier = Number(barrier ?? 4);
    } else if (strategy === 'UNDER') {
      // DIGITUNDER barrier=B wins when digit < B, so barrier=5 covers digits 0-4
      params.barrier = Number(barrier ?? 4) + 1;
    }
    // DIGITEVEN / DIGITODD require no barrier

    return new Promise((resolve, reject) => {
      const reqId = this._send({ buy: 1, price: Number(stake), parameters: params });
      this.pendingRequests.set(reqId, { resolve, reject });
    });
  }

  // Fetch historical candles or ticks. Use style='candles' + granularity for OHLC.
  ticksHistory({ symbol, style = 'ticks', granularity = 60, count = 1000, end = 'latest' }) {
    return new Promise((resolve, reject) => {
      const reqId = this._send({
        ticks_history: symbol,
        style, granularity, count, end,
      });
      this.pendingRequests.set(reqId, { resolve, reject });
    });
  }

  // Subscribe to streaming candles for a symbol. Each new candle (or update to
  // the live one) is delivered via `callback({ symbol, granularity, candle })`.
  // Internally uses ticks_history with subscribe=1 + style=candles.
  subscribeCandles(symbol, granularity, callback) {
    const key = `${symbol}_${granularity}`;
    this._candleSubscriptions = this._candleSubscriptions || new Map();
    this._candleSubscriptions.set(key, { symbol, granularity, callback, subscriptionId: null });
    this._send({
      ticks_history: symbol,
      style: 'candles',
      granularity,
      count: 1,
      end: 'latest',
      subscribe: 1,
    });
  }

  unsubscribeCandles(symbol, granularity) {
    const key = `${symbol}_${granularity}`;
    const sub = this._candleSubscriptions?.get(key);
    if (sub && sub.subscriptionId) this._send({ forget: sub.subscriptionId });
    this._candleSubscriptions?.delete(key);
  }

  // Place a multiplier trade (MULTUP / MULTDOWN). Stake is the deposit; loss is
  // bounded by stake (auto-stop-out). Optional limit_order sets SL/TP.
  placeMultiplier({ symbol, direction, stake, multiplier, currency = 'USD', stopLoss, takeProfit }) {
    const contractType = direction === 'UP' ? 'MULTUP' : 'MULTDOWN';
    const limit_order = {};
    if (stopLoss != null)   limit_order.stop_loss   = Number(stopLoss);
    if (takeProfit != null) limit_order.take_profit = Number(takeProfit);

    const params = {
      amount: stake,
      basis: 'stake',
      contract_type: contractType,
      currency,
      symbol,
      multiplier,
    };
    if (Object.keys(limit_order).length > 0) params.limit_order = limit_order;

    return new Promise((resolve, reject) => {
      const reqId = this._send({ buy: 1, price: Number(stake), parameters: params });
      this.pendingRequests.set(reqId, { resolve, reject });
    });
  }

  // Place an accumulator (ACCU) trade. Stake compounds by growth_rate per tick
  // while spot stays inside the dynamic barrier band; full stake loss on knock-out.
  // takeProfit (USD amount) is optional — without it, position runs until knock-out.
  placeAccumulator({ symbol, stake, growthRate, currency = 'USD', takeProfit }) {
    const limit_order = {};
    if (takeProfit != null) limit_order.take_profit = Number(takeProfit);

    const params = {
      amount: stake,
      basis: 'stake',
      contract_type: 'ACCU',
      currency,
      symbol,
      growth_rate: Number(growthRate),
    };
    if (Object.keys(limit_order).length > 0) params.limit_order = limit_order;

    return new Promise((resolve, reject) => {
      const reqId = this._send({ buy: 1, price: Number(stake), parameters: params });
      this.pendingRequests.set(reqId, { resolve, reject });
    });
  }

  // Modify limit_order (SL/TP) on an open multiplier contract.
  // Per Deriv's API, `limit_order.stop_loss` and `limit_order.take_profit` are
  // *USD amounts* in account currency (loss / profit thresholds), NOT price
  // levels. Callers convert from price levels via priceToLossAmount() in
  // utils/multiplierMath.js.
  updateMultiplier({ contractId, stopLossUsd, takeProfitUsd }) {
    const limit_order = {};
    if (stopLossUsd  != null) limit_order.stop_loss   = Number(stopLossUsd);
    if (takeProfitUsd != null) limit_order.take_profit = Number(takeProfitUsd);
    return new Promise((resolve, reject) => {
      const reqId = this._send({ contract_update: 1, contract_id: contractId, limit_order });
      this.pendingRequests.set(reqId, { resolve, reject });
    });
  }

  // ── Copy trading ────────────────────────────────────────────────────────
  // List all traders currently being copied + copiers copying us.
  copytradingList() {
    return new Promise((resolve, reject) => {
      const reqId = this._send({ copytrading_list: 1 });
      this.pendingRequests.set(reqId, { resolve, reject });
    });
  }

  // Fetch performance statistics for a trader by their (read-only) API token.
  // Returns: avg_profit, avg_loss, copiers, total_trades, performance_probability,
  //          monthly_profitable_trades, yearly_profitable_trades, etc.
  copytradingStatistics(traderToken) {
    return new Promise((resolve, reject) => {
      const reqId = this._send({ copytrading_statistics: 1, trader_token: traderToken });
      this.pendingRequests.set(reqId, { resolve, reject });
    });
  }

  // Begin copying a trader. Filters constrain WHICH of their trades get mirrored:
  //   assets:       array of symbol codes (e.g. ['R_10', 'R_75']) — empty = all
  //   trade_types:  array (e.g. ['DIGITMATCH', 'CALL']) — empty = all
  //   min_trade_stake / max_trade_stake: per-trade stake bounds in account currency
  copyStart(traderToken, filters = {}) {
    const payload = { copy_start: traderToken };
    if (Array.isArray(filters.assets)      && filters.assets.length > 0)     payload.assets = filters.assets;
    if (Array.isArray(filters.trade_types) && filters.trade_types.length > 0) payload.trade_types = filters.trade_types;
    if (filters.min_trade_stake != null) payload.min_trade_stake = Number(filters.min_trade_stake);
    if (filters.max_trade_stake != null) payload.max_trade_stake = Number(filters.max_trade_stake);
    return new Promise((resolve, reject) => {
      const reqId = this._send(payload);
      this.pendingRequests.set(reqId, { resolve, reject });
    });
  }

  copyStop(traderToken) {
    return new Promise((resolve, reject) => {
      const reqId = this._send({ copy_stop: traderToken });
      this.pendingRequests.set(reqId, { resolve, reject });
    });
  }

  // List all active tradable symbols (with pip sizes, market grouping, etc.)
  activeSymbols(productType = 'basic') {
    return new Promise((resolve, reject) => {
      const reqId = this._send({ active_symbols: productType, product_type: 'basic' });
      this.pendingRequests.set(reqId, { resolve, reject });
    });
  }

  // List available contract types and parameters for a single symbol.
  // Response contains: available[] with contract_type, min/max duration,
  // barriers, multipliers, growth_rates, etc.
  contractsFor(symbol, currency = 'USD') {
    return new Promise((resolve, reject) => {
      const reqId = this._send({ contracts_for: symbol, currency });
      this.pendingRequests.set(reqId, { resolve, reject });
    });
  }

  // Subscribe to an open contract for settlement updates
  subscribeContract(contractId, callback) {
    this._contractCallbacks.set(String(contractId), callback);
    this._send({ proposal_open_contract: 1, contract_id: contractId, subscribe: 1 });
  }

  disconnect() {
    if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
    this._reconnecting = false;
    if (this.ws) this.ws.terminate();
    this.connected = false;
    this.authorized = false;
    this.apiToken = null;
    this.accountInfo = null;
    this.subscriptions.clear();
    this._contractCallbacks.clear();
  }

  _send(data) {
    const reqId = this.reqId++;
    const msg = JSON.stringify({ ...data, req_id: reqId });
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(msg);
    return reqId;
  }

  _handleMessage(msg) {
    if (msg.error) {
      const pending = this.pendingRequests.get(msg.req_id);
      if (pending) {
        this.pendingRequests.delete(msg.req_id);
        pending.reject(new Error(msg.error.message));
      }
      return;
    }

    if (msg.req_id && this.pendingRequests.has(msg.req_id)) {
      const pending = this.pendingRequests.get(msg.req_id);
      this.pendingRequests.delete(msg.req_id);
      if (msg.msg_type === 'authorize' && msg.authorize) {
        this.authorized = true;
        this.accountInfo = msg.authorize;
        console.log('[Deriv] Authorized as', msg.authorize.loginid);
      }
      pending.resolve(msg);
      return;
    }

    if (msg.msg_type === 'balance' && msg.balance != null) {
      const bal = msg.balance.balance;
      if (bal != null) {
        if (this.accountInfo) this.accountInfo.balance = bal;
        if (this.onBalance) this.onBalance(bal);
      }
    }

    if (msg.msg_type === 'tick') {
      const { symbol, quote, epoch } = msg.tick;
      const sub = this.subscriptions.get(symbol);
      if (sub) {
        if (msg.subscription) sub.subscriptionId = msg.subscription.id;
        sub.callback({ symbol, quote, epoch });
      }
    }

    if (msg.msg_type === 'ohlc' && msg.ohlc) {
      const { symbol, granularity, open_time, open, high, low, close } = msg.ohlc;
      const key = `${symbol}_${granularity}`;
      const sub = this._candleSubscriptions?.get(key);
      if (sub) {
        if (msg.subscription) sub.subscriptionId = msg.subscription.id;
        sub.callback({
          symbol, granularity,
          candle: {
            epoch: Number(open_time),
            open: Number(open), high: Number(high),
            low: Number(low), close: Number(close),
          },
        });
      }
    }

    if (msg.msg_type === 'proposal_open_contract') {
      const contract = msg.proposal_open_contract;
      if (contract) {
        const cb = this._contractCallbacks.get(String(contract.contract_id));
        if (cb) {
          cb(contract);
          if (contract.is_sold) this._contractCallbacks.delete(String(contract.contract_id));
        }
      }
    }
  }

  async _scheduleReconnect() {
    if (this._reconnecting || !this.apiToken) return;
    this._reconnecting = true;
    this._reconnectTimer = setTimeout(async () => {
      try {
        await this.connect();
        if (this.apiToken) await this.authorize(this.apiToken);
        for (const [symbol] of this.subscriptions) {
          this._send({ ticks: symbol, subscribe: 1 });
          this.subscriptions.get(symbol).subscriptionId = null;
        }
      } catch (err) {
        console.error('[Deriv] Reconnect failed:', err.message);
        this._reconnecting = false;
        this._scheduleReconnect();
      }
    }, 5000);
  }
}

module.exports = DerivClient;
