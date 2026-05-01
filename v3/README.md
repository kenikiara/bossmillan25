# BossMillan25 v3

**A real-time signal scanner and risk-managed trade executor for Deriv synthetic indices.**

Built to be honest first. Three product engines (digits, multipliers, accumulators)
running through one validation pipeline, with a calibration chart you can publicly
verify. No invented confidence numbers. No "AI-powered" theatre. Every claim is testable.

## What it does

- Streams real Deriv tick + 1-minute candle data over WebSocket
- Three signal engines run in parallel:
  - **Digits** — statistical pattern detection (Matches / Differs / Over / Under) with chi-squared significance gating
  - **Multipliers** — EMA-trend + ATR-sized stop-loss / take-profit on `MULTUP` / `MULTDOWN`
  - **Accumulators** — quiet-regime detection for `ACCU`, growth-rate auto-selected from your account
- Every signal's confidence is **calibrated against out-of-sample backtest data**; the predicted-vs-actual chart is published on the History page
- Two automation modes:
  - **Plan A** — half-Kelly sizing, 58% calibrated win-rate gate, 5% daily loss cap, steady growth
  - **Plan B** — two-layer filter (stats + regime), 65% gate, 1 active trade, patient operator mode
- **Risk Calculator** panel shows transparent stake math — half-Kelly base, drawdown brake, volatility brake, correlation brake, hard caps. Every adjustment is shown to the user.
- **Multiplier trailing-stop UI** — quick actions for "Move SL → breakeven" and "Lock ½ profit", plus manual price-level inputs with live USD conversion
- **Copy Trading** via Deriv's `copytrading_*` API — look up any trader's stats, set filters, mirror their positions
- **OAuth** authentication with `app_register` + transparent `app_markup_percentage` disclosure
- **Audio + desktop notifications** that fire only when calibrated win rate clears a user threshold (not raw confidence)
- **Ctrl+K command palette** for keyboard-driven workflows
- Mobile-responsive — drawer pattern on phones, hamburger nav, scrollable tabs

## Quickstart

### Prerequisites

- Node.js 20+
- A Deriv account (real or demo)
- For OAuth + markup: an admin-scoped Deriv API token (one-time only, for `app_register`)

### Install

```bash
git clone https://github.com/kenikiara/bossmillan25.git
cd bossmillan25/v3

# server
cd server && npm install
cp .env.example .env
# edit .env: set DERIV_APP_ID (1089 is fine for development)

# client
cd ../client && npm install
```

### Run

```bash
# Terminal 1 — server
cd server && npm start

# Terminal 2 — client
cd client && npm run dev

# Open http://localhost:3000
```

### Connect

- Open Settings → "Connect with Deriv" (OAuth round-trip), or paste an API token if the app isn't yet registered
- Pick instruments in the left sidebar — tick + candle streams start immediately

### Validate

The single most important step before live trading:

```bash
# Archive ticks for 7+ days to disk
cd server && npm run archive

# Check progress
npm run archive:status

# Run a digit-mode backtest once you have data
npm run backtest -- R_10 2026-04 2026-05

# Run a multiplier-mode backtest
npm run backtest -- R_100 2026-03 2026-05 --mode multiplier

# Calibration map auto-merges — both products coexist in server/data/calibration.json
```

After backtests run, the calibration chart on the History page populates with real data. Use the dots' position relative to the diagonal to judge whether the engine's confidence numbers are honest. **If they're not, the answer is to stop trading and rebuild — not to tune the chart away.**

## Register your own app (optional, for distribution + markup revenue)

```bash
cd server && npm run register-app
# Interactive: enter admin token, app name, redirect URI, markup percentage (0-5%)
# Result is saved to server/data/app.json
# Restart the server — Settings page now shows "Connect with Deriv"
```

`app_markup_percentage` is honored by Deriv automatically; the markup amount is disclosed transparently on the Settings page whenever it's non-zero.

## Architecture

```
┌────────────────────────── Client (Next.js 15 + TypeScript) ─────────────────────────┐
│                                                                                       │
│  Header  →  Dashboard (5 tabs)  →  History  →  Copy Traders  →  Settings  →  Auto-T │
│                │                                                                      │
│                ▼                                                                      │
│   Risk Calculator panel · LowHangingFruit panel · InstrumentSidebar                  │
│   Drawer pattern on mobile · Ctrl+K command palette · audio + desktop alerts          │
└──────────────────────────────────────────────┬───────────────────────────────────────┘
                                               │ Socket.io + REST
                                               ▼
┌──────────────────── Server (Node.js + Express + Socket.io) ────────────────────────┐
│                                                                                      │
│   DerivClient (WebSocket)                                                           │
│      ├── ticks subscriptions                                                        │
│      ├── candles subscriptions                                                      │
│      ├── proposal_open_contract streaming                                           │
│      ├── place / update / sell / contracts_for / active_symbols                     │
│      └── copytrading_* API                                                           │
│                                                                                      │
│   Signal engines (per-tick / per-candle close)                                      │
│      ├── analysisEngine     (digits — chi-squared gated)                             │
│      ├── multiplierEngine   (EMA + ATR + breakout)                                  │
│      └── accumulatorEngine  (low-vol + tightness + no-breakout)                     │
│                                                                                      │
│   Risk + sizing                                                                      │
│      ├── positionSizing    (half-Kelly, hard caps)                                  │
│      ├── riskCalculator    (DD brake, vol brake, correlation, EV, ruin)             │
│      └── regimeDetector    (chi-squared + volatility ratio)                         │
│                                                                                      │
│   AutoTrader   (Plan A / Plan B routing, settlement watchdog, signal logging)       │
│                                                                                      │
│   Persistence (server/data/)                                                         │
│      ├── ticks/             (per-symbol per-month CSVs)                              │
│      ├── backtests/         (JSON reports per run)                                   │
│      ├── calibration.json   (predicted → actual win rate, merged across products)    │
│      ├── signals/           (every emitted signal with full state and blockedBy)     │
│      ├── tokens.json        (OAuth tokens, chmod 600 — gitignored)                  │
│      ├── app.json           (registered app config — gitignored)                    │
│      └── copy-targets.json  (active copy-trading targets — gitignored)              │
└─────────────────────────────────────────────────────────────────────────────────────┘
```

## Honest disclosure

- This isn't a money-printer. Trading synthetic indices has negative expected value by default; an edge has to be earned and validated.
- Confidence scores are meaningless until the calibration chart shows them clustering near the diagonal. The chart is published whether the data flatters us or not.
- Multipliers and accumulators are leveraged products. Stake-bounded loss is still loss.
- If you trade through a registered version of this app with a non-zero markup, Deriv routes that markup to the developer. The markup is disclosed automatically on the Settings page.
- Past performance — including any backtest result — does not predict future returns.
- This is not financial advice.

## Development scripts

```bash
# Server
npm start                          # production mode
npm run dev                        # same — no separate dev mode
npm run archive [SYMBOLS]          # archive Deriv tick data
npm run archive:status             # report tick counts per symbol/month
npm run backtest -- <SYM> <FROM> <TO> [--mode digit|multiplier]
npm run register-app               # interactive app_register CLI

# Client
npm run dev                        # Next.js dev server
npm run build                      # production build
npm run start                      # serve production build
```

## Documentation

- `IMPROVEMENT_PLAN.md` — the full senior-quant strategic plan, validation runbook, and v4 roadmap
- Code comments throughout `server/utils/*.js` document hypotheses, math, and known limitations

## License

MIT.
