require('dotenv').config();
const express  = require('express');
const http     = require('http');
const { Server } = require('socket.io');
const cors     = require('cors');
const mongoose = require('mongoose');
const WebSocket = require('ws');

const { TickBuffer, ProbabilityEngine, ScoreAggregator } = require('./utils/analysisEngine');
const matchesEngine = require('./utils/matchesEngine');
const Signal = require('./models/Signal');
const { authenticate } = require('./middleware/auth');

const app        = express();
const httpServer = http.createServer(app);
const io         = new Server(httpServer, {
  cors: { origin: process.env.CLIENT_URL || 'http://localhost:3000', credentials: true }
});

app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:3000', credentials: true }));
app.use(express.json());

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

app.get('/api/signals', authenticate, async (_req, res) => {
  try {
    const signals = await Signal.find().sort({ createdAt: -1 }).limit(50);
    res.json(signals);
  } catch {
    res.status(500).json({ error: 'Failed to fetch signals' });
  }
});

// Admin: update signal threshold at runtime
app.post('/api/admin/threshold', authenticate, (req, res) => {
  const { threshold } = req.body;
  if (typeof threshold !== 'number' || threshold < 50 || threshold > 99.9) {
    return res.status(400).json({ error: 'threshold must be a number between 50 and 99.9' });
  }
  THRESHOLD = threshold;
  res.json({ threshold: THRESHOLD });
});

// --- Analysis state ---
const SYMBOLS  = ['R_10', 'R_25', 'R_50', 'R_75', 'R_100'];
const buffers  = {};
const engine   = new ProbabilityEngine();
const aggregator = new ScoreAggregator();
let   THRESHOLD  = parseFloat(process.env.SIGNAL_THRESHOLD || '95');

// Track per-symbol match state for trend + signal age
const matchState = {};

SYMBOLS.forEach(s => {
  buffers[s] = new TickBuffer(500);
  matchState[s] = { confidence: 0, predictedDigit: -1, signalAge: 0 };
});

function getLastDigit(price) {
  const str = price.toString();
  return parseInt(str[str.length - 1], 10);
}

// --- Deriv WebSocket ---
let derivWs;

function connectDeriv() {
  const appId = process.env.DERIV_APP_ID || '1089';
  derivWs = new WebSocket(`wss://ws.binaryws.com/websockets/v3?app_id=${appId}`);

  derivWs.on('open', () => {
    console.log('[Deriv] Connected');
    SYMBOLS.forEach(symbol => {
      derivWs.send(JSON.stringify({ ticks: symbol, subscribe: 1 }));
    });
  });

  derivWs.on('message', (raw) => {
    let data;
    try { data = JSON.parse(raw); } catch { return; }
    if (data.msg_type !== 'tick' || !data.tick) return;

    const { symbol, quote, epoch } = data.tick;
    const digit = getLastDigit(quote);
    const tick  = { digit, price: quote, timestamp: epoch * 1000 };

    buffers[symbol].push(tick);

    const result = aggregator.aggregate(engine, buffers[symbol]);
    if (!result) return;

    io.emit('tick', {
      symbol, tick, digit,
      analysis: {
        frequency:   result.frequency,
        transitions: result.transitions,
        streak:      result.streak,
        volatility:  result.volatility,
        scores:      result.scores
      }
    });

    if (result.confidence >= THRESHOLD) {
      const signalData = {
        symbol,
        digit:      result.bestDigit,
        confidence: result.confidence,
        scores:     result.scores,
        tick:       quote
      };
      io.emit('signal', signalData);
      Signal.create(signalData).catch(err => console.error('[DB] Signal save error:', err));
    }

    // Matches/Differs analysis — emitted on every tick for live UI
    const matchResult = matchesEngine.analyze(buffers[symbol].ticks);
    if (matchResult) {
      const prev = matchState[symbol];
      const trend =
        matchResult.confidence > prev.confidence + 2 ? 'rising'  :
        matchResult.confidence < prev.confidence - 2 ? 'falling' : 'stable';
      const signalAge =
        prev.predictedDigit === matchResult.predictedDigit ? prev.signalAge + 1 : 1;

      matchState[symbol] = {
        confidence:     matchResult.confidence,
        predictedDigit: matchResult.predictedDigit,
        signalAge,
      };

      io.emit('match-update', { symbol, ...matchResult, trend, signalAge });
    }
  });

  derivWs.on('close', () => {
    console.log('[Deriv] Disconnected — reconnecting in 5s…');
    setTimeout(connectDeriv, 5000);
  });

  derivWs.on('error', err => console.error('[Deriv] Error:', err.message));
}

// --- Boot ---
async function start() {
  if (process.env.MONGODB_URI) {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('[DB] MongoDB connected');
  } else {
    console.warn('[DB] No MONGODB_URI set — running without persistence');
  }

  connectDeriv();

  const PORT = process.env.PORT || 4000;
  httpServer.listen(PORT, () => console.log(`[Server] Listening on port ${PORT}`));
}

start().catch(console.error);
