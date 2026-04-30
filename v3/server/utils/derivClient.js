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

  authorize(token) {
    this.apiToken = token;
    return new Promise((resolve, reject) => {
      const reqId = this._send({ authorize: token });
      this.pendingRequests.set(reqId, { resolve, reject });
    });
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

  // Place a digit trade directly (buy with parameters)
  placeTrade({ symbol, strategy, digit, barrier, stake, currency = 'USD', duration = 1 }) {
    const contractTypeMap = {
      MATCHES: 'DIGITMATCH',
      DIFFERS: 'DIGITDIFF',
      OVER:    'DIGITOVER',
      UNDER:   'DIGITUNDER',
    };
    const contractType = contractTypeMap[strategy];
    if (!contractType) return Promise.reject(new Error(`Unknown strategy: ${strategy}`));

    let prediction;
    if (strategy === 'MATCHES' || strategy === 'DIFFERS') prediction = digit;
    else if (strategy === 'OVER')  prediction = barrier;       // win if digit > barrier
    else if (strategy === 'UNDER') prediction = barrier + 1;   // win if digit < (barrier+1)

    return new Promise((resolve, reject) => {
      const reqId = this._send({
        buy: '1',
        price: stake,
        parameters: {
          amount: stake,
          basis: 'stake',
          contract_type: contractType,
          currency,
          duration,
          duration_unit: 't',
          symbol,
          prediction,
        },
      });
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

    if (msg.msg_type === 'tick') {
      const { symbol, quote, epoch } = msg.tick;
      const sub = this.subscriptions.get(symbol);
      if (sub) {
        if (msg.subscription) sub.subscriptionId = msg.subscription.id;
        sub.callback({ symbol, quote, epoch });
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
