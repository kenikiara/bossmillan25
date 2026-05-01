# BossMillan25 v3 — Improvement Plan & Handover Document

**Audience:** Claude (or any engineer) implementing this plan
**Author:** Senior quant review handover
**Date:** 2026-04-30

> **2026-04-30 amendment — Anthropic AI integration removed.**
> Plan B's Layer 3 was originally an LLM analyst (`server/utils/aiAnalyst.js`).
> It was unproven on digit signals and added latency, cost, and a security surface
> with no measurable edge. It has been replaced by `server/utils/signalValidator.js`,
> a neutral pass-through stub that preserves the Layer 3 injection point. When a
> non-digit product (multipliers / accumulators) is added and a validator earns its
> place via A/B comparison, plug it back in at this seam. References below to
> `aiAnalyst.js`, `claude-opus-4-5`, prompt caching, and Anthropic API key handling
> should be read as historical context, not current implementation.
**Project root:** `D:/dev mode/website projects/BossMillan25/v3`

---

## 0. READ THIS FIRST

This document hands over a full rebuild of the trading logic in BossMillan25 v3. The frontend, WebSocket layer, and overall architecture are good and should be preserved. What needs replacing is:

1. The **signal generation math** (currently relies on the gambler's fallacy)
2. The **confidence scoring** (currently uninvented numbers, not calibrated to real win rates)
3. The **position sizing** (currently fixed stake, no edge-based sizing)
4. The **AI integration** (currently a chatbot, should be a structured analyst)
5. The **validation layer** (currently nonexistent — no backtests)
6. The **security model** (API keys currently in localStorage cleartext)

The plan is delivered as **two execution paths** that share a common foundation:

- **Plan A — The Confident Architect:** slow, validated, for growing small accounts safely
- **Plan B — The Precision Sniper:** patient, multi-layer confirmed, for high-conviction trades

Both plans require the **Foundation Phase** to be completed first. That phase is non-negotiable.

**Rule of engagement:** Do not skip the Foundation Phase to get to "the cool part." If the backtests show no edge exists, that is a finding, not a failure. Report it and stop. We do not deploy a strategy without proof.

---

## 1. CRITICAL FLAWS BEING FIXED

| # | Flaw | Location | Severity |
|---|------|----------|----------|
| 1 | Gambler's fallacy in signal logic ("overdue digit") | `server/utils/analysisEngine.js` | Critical |
| 2 | Uncalibrated confidence scores (invented weights) | `server/utils/analysisEngine.js` | Critical |
| 3 | Zero backtesting infrastructure | (does not exist) | Critical |
| 4 | Digit extraction bug on prices ending in `.x0` | `server/utils/derivClient.js` | High |
| 5 | Fixed stake — no Kelly / risk-based sizing | `server/utils/autoTrader.js` | High |
| 6 | API keys in browser localStorage | `client/app/settings/`, `client/lib/` | High |
| 7 | Outdated/invalid Claude model id (`claude-opus-4-7`) | wherever AI is wired | Medium |
| 8 | AI used as chatbot, not analyst | wherever AI is wired | Medium |
| 9 | No Sharpe / Sortino / drawdown metrics | `client/app/history/` | Medium |
| 10 | No regime detection | (does not exist) | Medium |
| 11 | Possible auto-trader deadlock if a contract never settles | `server/utils/autoTrader.js` | Low |

---

## 2. FOUNDATION PHASE (MANDATORY — DO BEFORE PLAN A OR PLAN B)

Estimated time: **2–4 weeks** of focused work. No live capital is risked during this phase.

### 2.1 Fix the digit extraction bug

**File:** `server/utils/derivClient.js`

**Current code (broken):**
```javascript
function extractLastDigit(quote) {
  const str = quote.toString();
  const cleaned = str.replace('.', '');
  return parseInt(cleaned[cleaned.length - 1], 10);
}
```

**Problem:** `100.10` → `"10010"` → returns `0`, but the actual last decimal digit is `1`. Any quote where the smallest decimal place is zero gets mis-extracted.

**Fix:** Pad the decimal part to the instrument's pip precision before extracting.

```javascript
function extractLastDigit(quote, pipSize) {
  // pipSize = number of decimals the instrument quotes at (e.g. R_10 = 3)
  const fixed = Number(quote).toFixed(pipSize);   // "100.100"
  const cleaned = fixed.replace('.', '');         // "100100"
  return parseInt(cleaned[cleaned.length - 1], 10); // 0 (correct, last pip)
}
```

`pipSize` must be sourced from the Deriv `active_symbols` response (`pip` field) or hardcoded per instrument. Until this is fixed, **all frequency analysis is corrupted on a non-trivial fraction of ticks.**

### 2.2 Build a tick archive

Goal: store every tick we see, indefinitely, on the server. No external DB required — flat files are fine.

**New file:** `server/utils/tickArchive.js`

```javascript
const fs = require('fs');
const path = require('path');

const ARCHIVE_DIR = path.join(__dirname, '..', 'data', 'ticks');
const writers = new Map(); // symbol -> writeStream for current month

function getStream(symbol) {
  const month = new Date().toISOString().slice(0, 7); // "2026-04"
  const key = `${symbol}_${month}`;
  if (writers.has(key)) return writers.get(key);

  const dir = path.join(ARCHIVE_DIR, symbol);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${month}.csv`);
  const exists = fs.existsSync(file);
  const stream = fs.createWriteStream(file, { flags: 'a' });
  if (!exists) stream.write('epoch,quote,digit\n');
  writers.set(key, stream);
  return stream;
}

function archiveTick(symbol, epoch, quote, digit) {
  getStream(symbol).write(`${epoch},${quote},${digit}\n`);
}

module.exports = { archiveTick };
```

Wire `archiveTick(...)` into `derivClient.js` immediately after every successful tick parse. Start collecting NOW so backtesting has data sooner.

### 2.3 Build the offline backtester

**New file:** `server/utils/backtester.js`

Replays archived ticks through the analysis engine and records what would have happened.

Required outputs per backtest run:
- Total signals generated, by strategy and by confidence bin (60–69, 70–79, 80–89, 90+)
- Win rate per bin (out-of-sample)
- Expected value per signal (`(winRate * payout) - ((1-winRate) * stake)`)
- Maximum consecutive losses
- Equity curve if a fixed stake had been used
- Sharpe ratio (annualized)
- Maximum drawdown
- Calmar ratio (return / max drawdown)

The backtester must support:
- Loading N months of CSV ticks for a given symbol
- Replaying them through the existing analysis engine *without modification*
- Recording every signal the engine emits, plus the actual outcome at `recommendedTicks` later
- Splitting data into in-sample (e.g. first 70%) and out-of-sample (last 30%)

**Acceptance criterion:** Can run `node server/utils/backtester.js R_10 2025-08 2026-03` and get a JSON report.

### 2.4 Calibrate confidence scores

Once the backtester runs, the current confidence scores will be revealed as either calibrated or noise. The fix:

1. Run the backtester across all archived data
2. Group every signal into 5%-wide confidence buckets
3. Compute actual win rate per bucket
4. Build a calibration map: `{ rawScore → trueWinRate }`
5. Replace the displayed confidence number with `trueWinRate`

**New file:** `server/utils/calibration.js` — exports `calibrate(rawScore, strategy, symbol) → trueWinRate`

The UI must display the **calibrated** number, not the raw analysis score.

### 2.5 Statistical significance gate

Before any signal is emitted, it must pass a chi-squared test confirming the recent digit distribution is statistically distinguishable from uniform.

```javascript
function chiSquaredVsUniform(digitCounts, sampleSize) {
  const expected = sampleSize / 10;
  return digitCounts.reduce(
    (sum, c) => sum + Math.pow(c - expected, 2) / expected,
    0
  );
}
// df=9, p<0.05 → critical value ≈ 16.92
// df=9, p<0.01 → critical value ≈ 21.67
```

Integrate this into `analysisEngine.js`. Any signal whose underlying window fails the chi-squared test (`p > 0.05`) is suppressed. This single change will eliminate most current false signals.

### 2.6 Move secrets to the server

**Files affected:** `client/app/settings/`, anywhere localStorage stores `derivToken` or `anthropicKey`.

**Required changes:**
- Anthropic API key: server-side only. Move to `.env` on the server. Client never sees it. The client calls `/api/ai/analyze` and the server injects the key.
- Deriv token: still user-supplied, but should be sent to the server over HTTPS and held in a server-side session, not stored in localStorage. If localStorage is unavoidable for UX, encrypt it with a user-supplied passphrase.

**Add `.env.example` to `server/`:**
```
ANTHROPIC_API_KEY=sk-ant-...
DERIV_APP_ID=1089
PORT=4000
NODE_ENV=development
```

### 2.7 Fix the Claude model id

Anywhere the code references `claude-opus-4-7`, replace with a valid current model:
- For high-stakes analysis: `claude-opus-4-5`
- For fast routine validation: `claude-sonnet-4-6`

Add **prompt caching** on the system prompt — it's static and gets sent on every call. This cuts AI cost by ~90%.

```javascript
await anthropic.messages.create({
  model: 'claude-sonnet-4-6',
  max_tokens: 1024,
  system: [
    {
      type: 'text',
      text: AI_SYSTEM_PROMPT,
      cache_control: { type: 'ephemeral' }, // <-- prompt caching
    },
  ],
  messages: [{ role: 'user', content: userMessage }],
});
```

### 2.8 Add proper performance metrics

**File:** `client/app/history/`

Add to the history page:
- Sharpe ratio (annualized, assume 252 trading days, risk-free rate 0)
- Sortino ratio (downside deviation only)
- Maximum drawdown (peak-to-trough on equity curve)
- Profit factor (gross wins / gross losses)
- Expectancy per trade (`avgWin * winRate - avgLoss * lossRate`)
- Win rate, loss streak, current drawdown

**Foundation Phase exit criteria:**
- Tick archive is collecting for ≥6 instruments
- Backtester runs and produces JSON report
- Calibration map exists for at least one strategy/symbol pair
- Chi-squared gate is wired into the analysis engine
- API keys removed from localStorage
- Claude model id corrected and prompt caching added
- Performance metrics dashboard live

**Do not proceed to Plan A or Plan B until all of the above are true.**

---

## 3. PLAN A — THE CONFIDENT ARCHITECT

**For:** small accounts ($100–$500), risk-averse operators, anyone growing capital steadily over months.

**Core principle:** Only trade signals whose **backtested** win rate exceeds break-even by a verified margin. Size every trade with half-Kelly. Stop fast on losing days.

### 3.1 Signal filter

After the calibration map exists (Foundation 2.4), gate signals by **calibrated** win rate, not raw confidence.

For Deriv synthetic indices, typical payout is ~0.95× stake. Break-even win rate:
```
breakEven = 1 / (1 + payout) = 1 / 1.95 ≈ 51.3%
```

**Plan A threshold:** `calibratedWinRate ≥ 58%`

This gives ~7% edge above break-even. If no signals pass this filter on a given session, the system is silent. That is correct.

### 3.2 Position sizing — Half-Kelly

**New file:** `server/utils/positionSizing.js`

```javascript
function kellyFraction(winRate, payout) {
  // f* = (bp - q) / b  where b = payout (net), p = winRate, q = 1-p
  const b = payout;
  const p = winRate;
  const q = 1 - p;
  const k = (b * p - q) / b;
  return Math.max(0, k);
}

function halfKellyStake(bankroll, winRate, payout) {
  const f = kellyFraction(winRate, payout);
  return Math.floor(bankroll * f * 0.5 * 100) / 100; // half-Kelly, 2dp
}

module.exports = { kellyFraction, halfKellyStake };
```

For a 58% calibrated win rate at 0.95 payout:
- Kelly = (0.95 × 0.58 − 0.42) / 0.95 ≈ **0.137 (13.7%)**
- Half-Kelly = **6.85% of bankroll per trade**

On a $200 account that's ~$13.70 per trade. Sized to the math, not to the user's mood.

### 3.3 Plan A guardrails (enforced by the auto-trader)

Edit `server/utils/autoTrader.js` to enforce:

- Max **3 active trades** at once
- **Daily loss limit: 5%** of starting bankroll. Stop the bot for the day if hit.
- **Per-session 3-loss streak**: stop the bot, require manual restart
- Only trade instruments with ≥3 months of archived ticks
- Reject any signal where `calibratedWinRate < 58%`
- Reject any signal whose chi-squared gate failed
- Hard cap stake at 8% of bankroll regardless of Kelly output

### 3.4 Settlement timeout (fix the deadlock)

In `autoTrader.js`, add a watchdog: if a contract has not settled within `recommendedTicks * 2 seconds + 30s` of placement, force-resolve it as inconclusive, log it, and unlock the bot. No more dead-lock states.

### 3.5 Plan A success criteria

After 30 days of live operation on a small account:
- Live win rate within ±5 percentage points of backtested calibrated win rate
- Maximum drawdown ≤ 15% of starting bankroll
- Profit factor ≥ 1.3
- Sharpe ratio ≥ 1.0 (annualized)

If live results diverge materially from backtests, **stop trading and investigate** — either the regime changed, or there's an implementation bug.

---

## 4. PLAN B — THE PRECISION SNIPER

**For:** patient operators willing to wait hours between signals for high-conviction setups, with full understanding that fewer trades at higher size means higher variance per signal.

**Core principle:** Only trade when **three independent layers** of analysis agree. Size up because the evidence justifies it. Accept long quiet periods as the cost of precision.

### 4.1 The three layers

#### Layer 1 — Statistical Pattern Engine

The existing `analysisEngine.js`, after Foundation Phase fixes:
- Digit extraction bug fixed
- Confidence calibrated against backtests
- Chi-squared gate active
- Threshold raised to **calibratedWinRate ≥ 65%**

#### Layer 2 — Regime Detector

**New file:** `server/utils/regimeDetector.js`

Computes a regime score on a rolling 500-tick window:

```javascript
function regimeScore(tickBuffer) {
  const recent = tickBuffer.slice(-500);
  if (recent.length < 500) return { score: 0, active: false };

  const counts = Array(10).fill(0);
  recent.forEach(d => counts[d]++);

  // Chi-squared vs uniform
  const expected = 50;
  const chiSq = counts.reduce(
    (s, c) => s + Math.pow(c - expected, 2) / expected,
    0
  );

  // Volatility regime: tick-to-tick variance vs 30-day baseline
  // (load baseline from archive at startup)
  const recentVar = computeVariance(recent);
  const baselineVar = loadBaselineVariance(); // from tickArchive
  const volRatio = recentVar / baselineVar;

  // Score: 0-100. >65 means regime is "tradeable" (non-uniform, stable vol)
  const chiComponent = Math.min(50, (chiSq / 25) * 50);
  const volComponent = volRatio > 0.5 && volRatio < 2.0 ? 50 : 20;
  const score = chiComponent + volComponent;

  return { score, active: score >= 65, chiSq, volRatio };
}
```

Plan B requires `regimeScore.active === true` before any trade fires.

#### Layer 3 — Claude as Analyst

**New file:** `server/utils/aiAnalyst.js`

When Layer 1 and Layer 2 both pass, Claude gets called with a structured analytical prompt and returns a JSON adjustment.

```javascript
const ANALYST_SYSTEM = `You are a quantitative analyst reviewing a proposed trade signal on a Deriv synthetic index. You will receive the recent digit sequence and the proposed signal. Your job is NOT to reason about whether digits are "due" — they aren't, the underlying RNG is uniform. Your job is to look for:
1. Whether the recent window shows a statistically anomalous digit distribution (the chi-squared has already flagged it; you confirm or reject)
2. Whether the proposed signal is consistent with the type of anomaly observed
3. Any obvious sample-size issue or short-window artifact

Output ONLY a JSON object: { "adjustment": -1 | 0 | +1, "reason": "<one sentence>" }
- -1: weaken/reject the signal
-  0: neutral (proceed at base size)
- +1: confirm signal (proceed at boosted size)
Never output prose. Never output more than one sentence in "reason".`;

async function analyzeSignal({ symbol, recentDigits, signal, layer1, layer2 }) {
  const userMsg = `INSTRUMENT: ${symbol}
LAST 200 DIGITS: ${recentDigits.slice(-200).join(',')}
SIGNAL: ${signal.type} target=${signal.target} ticks=${signal.recommendedTicks}
LAYER 1 CALIBRATED WIN RATE: ${(layer1.calibratedWinRate * 100).toFixed(1)}%
LAYER 2 REGIME: chiSq=${layer2.chiSq.toFixed(1)}, volRatio=${layer2.volRatio.toFixed(2)}, score=${layer2.score}`;

  const resp = await anthropic.messages.create({
    model: 'claude-opus-4-5',
    max_tokens: 200,
    system: [{ type: 'text', text: ANALYST_SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: userMsg }],
  });
  return JSON.parse(resp.content[0].text);
}
```

**Hard requirements:**
- Strict JSON parsing; on parse failure treat as `adjustment: 0`
- 5-second timeout; on timeout treat as `adjustment: 0`
- Cache the system prompt (saves ~90% on tokens)
- Rate limit: max 1 call per signal, max 60 calls per hour

### 4.2 Plan B position sizing

```javascript
function planBStake(bankroll, calibratedWinRate, regimeScore, aiAdjustment) {
  const baseStake = halfKellyStake(bankroll, calibratedWinRate, 0.95);

  // Regime multiplier: 1.0 at score=65, up to 1.5 at score=100
  const regimeMult = 1.0 + Math.max(0, (regimeScore - 65) / 70);

  // AI multiplier: -1 → 0.7×, 0 → 1.0×, +1 → 1.3×
  const aiMult = 1.0 + (aiAdjustment * 0.3);

  // Hard cap at 8% of bankroll
  const sized = baseStake * regimeMult * aiMult;
  return Math.min(sized, bankroll * 0.08);
}
```

### 4.3 Plan B guardrails

- Maximum **1 active trade** at a time (precision over volume)
- Daily loss limit: 8% of starting bankroll
- 2 consecutive losses → 1-hour cooldown enforced by the bot
- AI rejection (`adjustment: -1`) → signal blocked, logged for review
- Regime inactive → signal blocked even if Layer 1 fired strongly
- Minimum hold period between trades: 5 minutes (prevents over-trading on signal clusters)

### 4.4 Plan B logging requirements

Every signal that Layer 1 emits must be logged with full state, regardless of whether it passes Layers 2 and 3:

```
{
  "timestamp": ...,
  "symbol": ...,
  "layer1": { "passed": true, "calibratedWinRate": 0.71 },
  "layer2": { "passed": false, "score": 58, "chiSq": 12.4 },
  "layer3": null,  // not called because layer 2 failed
  "executed": false,
  "blockedBy": "layer2_regime_inactive"
}
```

Store in `server/data/signals/<YYYY-MM-DD>.jsonl`. This is the feedback loop — weekly review of these logs is how the thresholds get tuned.

---

## 5. UI / FRONTEND CHANGES

**File:** `client/lib/scannerContext.tsx` and signal card components.

- Replace raw confidence display with calibrated win rate (sourced from server)
- Add a "Layers" indicator on signal cards: 🟢 L1 / 🟢 L2 / 🟢 L3 (Plan B mode) or 🟢 L1 only (Plan A mode)
- Add regime status indicator in the header (Active / Inactive)
- Add to history page: Sharpe, Sortino, Max DD, Profit Factor, Expectancy
- Add a "Plan A / Plan B" toggle in settings that controls which threshold/sizing module is active

**File:** `client/app/auto-trading/`

- Add controls for Plan A / Plan B mode selection
- Display current bankroll, today's P&L, today's loss limit, current drawdown
- Add cooldown indicator (Plan B: shows time until next trade allowed)

---

## 6. TASK BREAKDOWN FOR IMPLEMENTATION

Suggested task ordering (each can be a separate PR / commit):

1. **Fix digit extraction** — `server/utils/derivClient.js` (≤ 1 hour)
2. **Move secrets to server** — `.env`, `server/server.js`, client settings page (≤ 4 hours)
3. **Fix Claude model id + prompt caching** — wherever AI is wired (≤ 2 hours)
4. **Tick archive** — new `server/utils/tickArchive.js`, wire into `derivClient.js` (≤ 4 hours)
5. **Backtester** — new `server/utils/backtester.js` (≤ 1 week)
6. **Calibration map** — new `server/utils/calibration.js` (≤ 1 day, depends on #5)
7. **Chi-squared gate** — modify `server/utils/analysisEngine.js` (≤ half day)
8. **Performance metrics on history page** — `client/app/history/` (≤ 1 day)
9. **Position sizing module** — new `server/utils/positionSizing.js` (≤ half day)
10. **Settlement watchdog** — modify `server/utils/autoTrader.js` (≤ 2 hours)
11. **Plan A bot mode** — extend `autoTrader.js` with Plan A guardrails (≤ 1 day)
12. **Regime detector** — new `server/utils/regimeDetector.js` (≤ 1 day)
13. **AI analyst integration** — new `server/utils/aiAnalyst.js` (≤ 1 day)
14. **Plan B bot mode** — extend `autoTrader.js` with three-layer logic (≤ 2 days)
15. **Signal logging** — new `server/data/signals/` write path + log every signal regardless of execution (≤ half day)
16. **UI: Plan A/B toggle, layer indicators, regime indicator** — `client/lib/`, signal cards (≤ 2 days)

**Tasks 1–10 are the Foundation Phase. Tasks 11 is Plan A. Tasks 12–14 are Plan B. Tasks 15–16 support both.**

---

## 7. WHAT NOT TO DO

- **Do not** trade live until the Foundation Phase is complete and backtests show positive expected value on out-of-sample data.
- **Do not** "tune" thresholds by adjusting them until backtests look good — that is overfitting. Use a strict in-sample/out-of-sample split.
- **Do not** delete the existing analysis engine. We may discover after backtests that some specific signal types do have an edge in specific regimes. Wrap it, gate it, calibrate it — don't replace it blindly.
- **Do not** raise Kelly to full-Kelly because "the math says it's optimal." Full-Kelly assumes perfectly known win rate; we have an estimated win rate from backtests, which is necessarily noisy. Half-Kelly is the standard compromise.
- **Do not** skip the chi-squared gate "to get more signals." Fewer correct signals beats more wrong ones.
- **Do not** put the Anthropic API key on the client. Ever.

---

## 8. ACCEPTANCE CRITERIA

The plan is "done" when all of the following are true:

- [ ] All Foundation Phase exit criteria met (see §2)
- [ ] Backtester report exists for at least 3 instruments over ≥3 months of data
- [ ] Calibration map applied to displayed confidence in the UI
- [ ] Plan A and Plan B selectable in settings
- [ ] Signal logs being written to `server/data/signals/`
- [ ] Performance metrics (Sharpe, Sortino, Max DD, Profit Factor, Expectancy) displayed on history page
- [ ] No API keys in browser localStorage
- [ ] Settlement watchdog prevents bot deadlock
- [ ] Documentation in this file is updated to reflect any deviations from the plan

---

## 9. OPEN QUESTIONS FOR THE USER

Implementer should ask the user before making decisions on:

1. **Bankroll currency**: which Deriv account currency are we sizing against? (Affects min stake floors.)
2. **Instrument priority**: which 3 instruments should we focus archiving + backtesting on first?
3. **Plan A/B coexistence**: should both modes share one bankroll, or split into two virtual sub-accounts?
4. **AI cost ceiling**: monthly Anthropic budget cap? (Drives rate limits in Layer 3.)
5. **Live trading start**: paper-trade for how long after backtests before going live?

---

## 10. CLOSING NOTE

The current system has a strong skeleton. The data plumbing, the WebSocket layer, the React UI, the Socket.io flow — these are not the problem and should be preserved. What's being replaced is the *logic that decides when to trade* and *how much*. That replacement is grounded in three principles:

1. **Trade only validated edges.** No edge in backtests = no live trading. Period.
2. **Size by math, not mood.** Half-Kelly with hard caps. Position size is a calculation, not a decision.
3. **Use AI as an analyst, not a cheerleader.** Structured prompts, JSON output, strict timeouts, prompt caching.

If the backtests reveal that the existing strategy has no edge — which is the most likely outcome on truly random digit sequences — that is a *valuable finding*. It saves the user from losing money. The next step then becomes: hypothesize a different signal (time-of-day effects, volatility-conditioned entries, cross-instrument correlation), backtest that, and iterate.

The goal is not to make this specific strategy work. The goal is to build the **machinery** that lets us know whether *any* strategy works, and then size correctly when one does.

— End of handover document.

---

## 11. VALIDATION RUNBOOK (Post-Implementation)

The code is built. This section is the **operational checklist** for actually using it. Do these in order. Do not skip steps.

### 11.1 Loose ends to clean up before validation

- [ ] **Remove stale localStorage AI-key reads** in `client/components/AIAssistant.tsx` (lines ~24, 46, 98) and `client/lib/scannerContext.tsx` (~line 302). The key is now server-side only; these reads are dead code that re-introduce the security hole.
- [ ] **Extend `PIP_SIZE` table** in `server/utils/analysisEngine.js` to include Crash/Boom/Jump/Step indices. Cross-reference Deriv's `active_symbols` API (`pip` field) for the correct precision per instrument. Until done, those instruments have potentially-wrong digit extraction.
- [ ] **Verify Plan A / Plan B toggle is actually wired in the UI** in `client/components/BotControls.tsx` and `client/app/settings/page.tsx`. The server accepts `mode: 'planA' | 'planB' | 'manual'`; confirm the user can pick.

### 11.2 Phase 1 — Data Collection (Days 1–7)

The `npm run archive` script connects to Deriv with a read-only token, subscribes to the default symbol set, and writes ticks to `server/data/ticks/<symbol>/<YYYY-MM>.csv`. It places no trades.

```bash
cd server
npm run archive                     # all default symbols
npm run archive R_10,R_25,R_75      # specific symbols only
```

Run this in a long-lived terminal (or behind `pm2` / `tmux`) for **at least 7 days continuous** before attempting a first backtest.

Check progress at any time:

```bash
npm run archive:status
```

This prints per-symbol per-month tick counts and date ranges. Hint output tells you when you have enough data for a backtest (~50,000 ticks per symbol minimum).

**Acceptance for Phase 1:**
- [ ] Archive directory `server/data/ticks/` exists and is being written to
- [ ] At least 5 symbols have ≥50,000 ticks each
- [ ] Continuous coverage of ≥7 days for at least one symbol
- [ ] No tick gaps longer than 5 minutes during normal market hours (verify via timestamps in CSVs)

### 11.3 Phase 2 — First Backtest (Day 8)

Pick the symbol with the most archived data. Run:

```bash
npm run backtest -- R_10 2026-04 2026-05
```

Read the JSON report **honestly**:

- **`breakEvenWinRate`** is ~51.3%. Any signal bin below this number has negative expected value.
- **Per-bin win rates** (`buckets` in the calibration output) tell you whether confidence scores correlate with actual win rates. If `60–69%` confidence wins ~50% of the time and `90%+` confidence also wins ~50% of the time, the confidence score is noise and Plan A's filter is filtering nothing.
- **Sharpe ratio** below 0.5 → not worth trading. Below 0 → strategy actively loses money.
- **Out-of-sample win rate vs in-sample** — if they diverge by more than 5 percentage points, you're overfitting.

**Acceptance for Phase 2:**
- [ ] Backtest completes without error
- [ ] `server/data/calibration.json` is written
- [ ] At least one strategy/symbol/confidence-bin combination shows trueWinRate ≥ 58% (Plan A threshold) on **out-of-sample** data
- [ ] Calibration loads cleanly on server restart (`[Calibration] Loaded from ...` appears in server logs)

**If no bin reaches 58% on out-of-sample:** stop. The strategy has no demonstrated edge. Do not proceed to live trading. Either gather more data (some edges are seasonal), or hypothesize a new signal type (time-of-day filtering, volatility regime conditioning, cross-instrument correlation) and rebuild.

### 11.4 Phase 3 — Paper Validation (Days 9–22)

Even if backtests pass, **do not deploy to a real-money account on day 9.** Run Plan A on Deriv's demo account for 14 days minimum.

What to compare:

| Metric | Backtest Predicts | Live Demo Should Show |
|--------|-------------------|------------------------|
| Win rate per bin | X% | Within ±5pp of X% |
| Daily drawdown | ≤Y% | ≤Y% (no surprise drops) |
| Signal frequency | Z/day | Z/day (within 30%) |
| Sharpe ratio | S | ≥ 0.5 × S |

Divergence flags:
- Live win rate below backtest by >5pp → either backtest is overfit, or market regime changed
- Signal frequency very different → digit extraction or chi-squared gate behaving differently in real-time vs replay
- Sharpe collapsing → variance is higher than backtest; check tick gaps and slippage

**Acceptance for Phase 3:**
- [ ] 14 consecutive days of paper trading on Plan A
- [ ] Live win rate within ±5pp of backtested calibrated win rate per bin
- [ ] No bot deadlocks (watchdog never had to fire on >5% of trades)
- [ ] Daily loss limit never breached on paper
- [ ] Signal logs in `server/data/signals/` show `executed: true` rate consistent with backtest expectations

### 11.5 Phase 4 — Live Plan A (Week 4+)

Deposit a **small** amount on a real account (start: $50–$100, never more than you can lose). Run Plan A only. Plan B stays disabled until Plan A has 30+ days of live data.

Weekly review (Sundays, 1 hour):

1. Open `server/data/signals/<week>.jsonl` — review `blockedBy` distribution
2. Open the history page — note Sharpe, Sortino, max drawdown for the week
3. Compare live week's win rate per bin against backtest baseline
4. Note any symbols that consistently underperform — consider removing from watchlist
5. Re-run backtest on the latest month of archived data — has calibration drifted?

**Acceptance for Phase 4 (graduation to Plan B trial):**
- [ ] 30 days continuous live operation on Plan A
- [ ] Net positive PnL OR explicit acceptance that the loss is within acceptable backtest variance
- [ ] Sharpe ≥ 1.0 (annualized)
- [ ] Max drawdown ≤ 15% of starting bankroll
- [ ] Profit factor ≥ 1.3
- [ ] No bot crashes, no dead contracts, no integrity errors in signal logs

### 11.6 Phase 5 — Plan B Activation (Week 8+)

Only enable Plan B if Phase 4 acceptance criteria are all met. Plan B trades less frequently and at higher size — it amplifies whatever Plan A demonstrated. If Plan A was unprofitable, Plan B will be more unprofitable. Do not skip ahead.

Plan B activation checklist:
- [ ] `ANTHROPIC_API_KEY` present in `server/.env`
- [ ] AI rate limit budget defined (60 calls/hour by default — adjust if hitting limit)
- [ ] Regime baseline variance loaded from real archived ticks (check `[RegimeDetector] Loaded baseline for ...` log on server start, or add it if missing)
- [ ] Run Plan B on demo for 7 days first; verify three-layer filter actually fires (some sessions will have zero qualifying signals — that's correct)
- [ ] Live Plan B starts on the same small bankroll, separately tracked

### 11.7 Quick Reference: Operator Commands

```bash
# Server (main app)
cd server && npm start

# Tick archiving (run continuously, separate process)
cd server && npm run archive

# Check archive progress
cd server && npm run archive:status

# Digit-mode backtest (default)
cd server && npm run backtest -- R_10 2026-04 2026-05

# Multiplier-mode backtest — aggregates archived ticks into 60s candles,
# replays through the multiplier engine, walks forward through ticks for
# SL/TP outcome resolution. Calibration is MERGED, not replaced.
cd server && npm run backtest -- R_100 2026-03 2026-05 --mode multiplier
cd server && npm run backtest -- R_100 2026-03 2026-05 --mode multiplier --granularity 300

# Each backtest writes:
#   server/data/backtests/<symbol>_<mode>_<from>_<to>.json
#   merges into server/data/calibration.json (preserves other strategies/symbols)

# Register the app with Deriv to enable OAuth + markup. One-time, interactive.
# Requires an ADMIN-scoped Deriv API token (Read+Trade is not enough).
cd server && npm run register-app
# Or with flags to skip prompts:
cd server && npm run register-app -- \
  --token <admin-token> \
  --name BossMillan25 \
  --redirect http://localhost:3000/oauth/callback \
  --markup 0.5
```

### 11.10 OAuth + monetization setup

After running `npm run register-app`:

1. The CLI persists `server/data/app.json` with the new `app_id` and your markup percentage.
2. Restart the server. Logs will show: `[Server] App: BossMillan25 (id 12345, markup 0.5%)`.
3. Settings page now shows **"Connect with Deriv"** instead of token paste.
4. User flow:
   - Click "Connect with Deriv" → redirected to `oauth.deriv.com/oauth2/authorize?app_id=...`
   - User logs in on Deriv (out-of-band; password never touches your app)
   - Deriv redirects back to `/oauth/callback?token1=...&acct1=...&cur1=USD&token2=...`
   - Callback page parses tokens, POSTs to `/api/oauth/callback`, server stores in `server/data/tokens.json`
   - Server authorizes the WebSocket against the first token
   - Address bar is sanitized so tokens don't leak into browser history
5. Multi-account: every account the user authorized appears under "Switch account" — clicking switches the live WebSocket to that account.
6. Markup disclosure section appears on the Settings page automatically when registered markup > 0%.
7. On server restart, persisted tokens auto-restore — no re-OAuth needed unless the user explicitly disconnects.

**Hardening for hosted multi-tenant deployment** (out of scope for v3, listed for the next major version):
- Replace `tokens.json` with an encrypted DB keyed by user session id
- Add user authentication (sessions, JWTs) so one server instance serves many users
- Use envelope encryption with a KMS for token-at-rest
- Add CSRF state parameter to the OAuth login URL
- Move `redirect_uri` to your public domain + HTTPS

### 11.8 Failure Modes to Watch For

| Symptom | Likely Cause | Action |
|---------|--------------|--------|
| `archive:status` shows zero ticks | DERIV_API_TOKEN missing or invalid | Check `server/.env` |
| Backtest reports `Not enough ticks` | Need ≥500 ticks; usually need 50,000+ for a useful report | Keep archiving, retry |
| All confidence bins ~10% (matches) or ~50% (over/under) win rate | Strategy has no edge — digits are random as expected | Stop. New hypothesis needed. |
| Live win rate diverges from backtest after week 1 | Regime change, or implementation drift between live and backtest | Stop trading; investigate before resuming |
| AI analyst always returns adjustment 0 | Likely silently erroring (timeout or parse fail) | Check server logs for `[AIAnalyst] Error:` |
| Bot stops with `daily_loss_limit` repeatedly | Strategy is bleeding; backtest expectations were optimistic | Reduce stake or pause to re-validate |
| Plan B never fires a trade | Layer 2 (regime) or Layer 3 (AI) blocking everything; this is often correct | Check signal logs `blockedBy` distribution |

### 11.9 What "Done" Means

The validation phase is complete and the system is "trusted" when:

- [ ] 60+ days of live Plan A operation
- [ ] Backtests have been re-run monthly and calibration updated
- [ ] Sharpe ≥ 1.0 sustained across two non-overlapping 30-day windows
- [ ] Plan B has 30+ days of live operation under same standards
- [ ] Weekly review cadence is established and being followed

Anything less is "still in validation." Treat the system as experimental until then, regardless of how clean the code looks.

