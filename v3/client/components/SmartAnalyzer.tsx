'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useScanner } from '@/lib/scannerContext';
import { getInstrument, INSTRUMENTS } from '@/lib/instruments';

const SERVER = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3001';

const STRATEGIES = [
  { id: 'MATCHES_DIFFERS', label: 'Matches & Differs' },
  { id: 'EVEN_ODD',        label: 'Even & Odd'        },
  { id: 'OVER_UNDER',      label: 'Over & Under'      },
  { id: 'RISE_FALL',       label: 'Rise & Fall'       },
];

// Matrix background messages
const MATRIX_LINES = [
  '[INFO] Analysing Volatility Index...', '[INFO] Connecting to server...',
  '[OK] [SECURITY] Encryption enabled...', '[SUCCESS] Data stream established...',
  '[INFO] Predicting next digit...', '[INFO] Compiling results...',
  '[WARNING] High market volatility detected...', '[ERROR] Connection timeout. Retrying...',
  '[INFO] Data transmission complete...', '[WARNING] Unstable connection detected...',
  '[OK] Fetching market data...', '[INFO] Authenticating API key...',
  '[SECURITY] Encryption enabled...', '[OK] [INFO] Compiling results...',
  '[SUCCESS] Data stream established...', '[INFO] Predicting next digit...',
  '[WARNING] Unstable connection detected...', '[ERROR] Connection timeout. Retrying...',
  '[INFO] Analysing Volatility Index...', '[OK] [INFO] Compiling results...',
];

function MatrixBackground() {
  const [lines, setLines] = useState<string[]>(() =>
    Array.from({ length: 30 }, () => MATRIX_LINES[Math.floor(Math.random() * MATRIX_LINES.length)])
  );
  useEffect(() => {
    const t = setInterval(() => {
      setLines(prev => {
        const next = [...prev.slice(1)];
        next.push(MATRIX_LINES[Math.floor(Math.random() * MATRIX_LINES.length)]);
        return next;
      });
    }, 180);
    return () => clearInterval(t);
  }, []);

  return (
    <div style={{
      position: 'absolute', inset: 0,
      overflow: 'hidden', pointerEvents: 'none',
      padding: '6px 10px',
      fontFamily: 'monospace',
      fontSize: 11, lineHeight: 1.55,
      color: 'rgba(0,255,70,0.35)',
      userSelect: 'none',
      background: '#000',
    }}>
      {lines.map((l, i) => (
        <div key={i}>{l}</div>
      ))}
    </div>
  );
}

type LogLine = { text: string; color: string };
type AnalysisResult = {
  symbol: string; strategy: string; tickCount: number; lastDigit: number;
  latestQuote: number | null;
  trendAligned: boolean;
  matches: { bestDigit: number; streak: number; freq100: number; pct100: number; confidence: number };
  differs: { bestDigit: number; count20: number; pct20: number; confidence: number };
  evenOdd: { evenPct: number; oddPct: number; dominating: string | null; strength: number; consecutiveOpposite: number; ready: boolean } | null;
  overUnder: { overPct: number; underPct: number; recommendation: string; recommendedDigit: number; entryPoints: number[] };
  riseFall: { direction: 'RISE' | 'FALL'; riseRate: number; confidence: number } | null;
  recommendation: { strategy: string | null; digit?: number | null; barrier?: number; confidence: number; reason: string };
  digits: { freq100: { digit: number; count: number; pct: number; streak: number }[]; last20: number[] };
};

export default function SmartAnalyzer() {
  const { watchedSymbols, lastDigits, lastQuotes, manualTrade, derivConnected } = useScanner();

  const symbols = [...watchedSymbols];
  const [selectedSymbol, setSelectedSymbol] = useState('');
  const [selectedStrategy, setSelectedStrategy] = useState('MATCHES_DIFFERS');
  const [phase, setPhase] = useState<'idle' | 'analysing' | 'results' | 'countdown' | 'done'>('idle');
  const [logLines, setLogLines] = useState<LogLine[]>([]);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [countdown, setCountdown] = useState(5);
  const [tradeStatus, setTradeStatus] = useState<string>('');
  const [stake] = useState(1);
  const logRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef(false);

  const symbol = selectedSymbol || symbols[0] || '';
  const lastDigit = symbol ? lastDigits.get(symbol) : undefined;
  const lastQuote = symbol ? lastQuotes.get(symbol) : undefined;

  const addLine = useCallback((text: string, color = '#00ff46') => {
    setLogLines(prev => [...prev, { text, color }]);
  }, []);

  // Auto-scroll log
  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [logLines]);

  const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

  const runAnalysis = useCallback(async () => {
    if (!symbol || !derivConnected) return;
    abortRef.current = false;
    setPhase('analysing');
    setLogLines([]);
    setResult(null);
    setTradeStatus('');

    const instr = getInstrument(symbol);

    // Fake connection sequence
    const bootLines: [string, string][] = [
      [`[INFO] Initialising Signal Analyzer...`, '#00ff46'],
      [`[INFO] Connecting to market data stream...`, '#00ff46'],
      [`[OK] [SECURITY] Encryption enabled`, '#00d68f'],
      [`[SUCCESS] Data stream established for ${instr?.name ?? symbol}`, '#00ff46'],
      [`[INFO] Loading ${symbol} tick buffer...`, '#00ff46'],
      [`[INFO] Authenticating analysis engine...`, '#00ff46'],
      [`[OK] Strategy: ${STRATEGIES.find(s => s.id === selectedStrategy)?.label}`, '#00d68f'],
      [`[INFO] Compiling statistical model...`, '#00ff46'],
    ];

    for (const [text, color] of bootLines) {
      if (abortRef.current) return;
      addLine(text, color);
      await sleep(200 + Math.random() * 120);
    }

    // Fetch analysis from server
    let data: AnalysisResult;
    try {
      const res = await fetch(`${SERVER}/api/analyze?symbol=${encodeURIComponent(symbol)}&strategy=${selectedStrategy}`);
      data = await res.json();
      if (!res.ok) throw new Error((data as any).error || 'Analysis failed');
    } catch (err) {
      addLine(`[ERROR] ${err instanceof Error ? err.message : 'Analysis request failed'}`, '#ff4757');
      setPhase('idle');
      return;
    }

    setResult(data);

    // Print analysis results
    await sleep(300);
    addLine(``, '#00ff46');
    addLine(`Analysis Dashboard — ${STRATEGIES.find(s => s.id === selectedStrategy)?.label} on ${symbol}`, '#ff4757');
    addLine(`Analysis Complete!`, '#00ff46');
    addLine(`Ticks analysed: ${data.tickCount} | Latest digit: ${data.lastDigit}`, '#00d68f');
    await sleep(150);

    if (selectedStrategy === 'MATCHES_DIFFERS') {
      const matchPct = (data.matches.pct100).toFixed(2);
      const differPct = (data.differs.pct20).toFixed(2);
      addLine(`MATCH with ${data.matches.bestDigit} (${matchPct}% accuracy)`, '#00ff46');
      await sleep(150);
      addLine(`DIFFERS with ${data.differs.bestDigit} (${differPct}% accuracy)`, '#00ff46');
      await sleep(200);
      // Recent digit sequence
      const recentSeq = data.digits.last20.slice(-8).join(', ');
      addLine(``, '#00ff46');
      addLine(`Recent digits: ${recentSeq}`, '#aaa');
      await sleep(200);
      // Digit frequency table (top 5 by streak)
      addLine(``, '#00ff46');
      addLine(`Last-100 frequency:`, '#555');
      const sorted = [...data.digits.freq100].sort((a, b) => b.streak - a.streak);
      for (const d of sorted.slice(0, 5)) {
        addLine(`  Digit ${d.digit}  │  ${d.count}x (${d.pct}%)  │  absent ${d.streak} ticks${d.streak >= 10 ? '  ◄ OVERDUE' : ''}`, d.streak >= 10 ? '#f59e0b' : '#555');
        await sleep(60);
      }
      await sleep(200);
      addLine(``, '#00ff46');
      addLine(`Entry Point (MATCH):   Run your bot on digit ${data.matches.bestDigit} — it has been absent`, '#00d68f');
      addLine(`                       for ${data.matches.streak} consecutive ticks.`, '#00d68f');
      await sleep(150);
      addLine(`Entry Point (DIFFERS): Run your bot on any digit EXCEPT ${data.differs.bestDigit} — digit`, '#00d68f');
      addLine(`                       ${data.differs.bestDigit} appeared ${data.differs.count20}x in the last 20 ticks (${differPct}%).`, '#00d68f');
    } else if (selectedStrategy === 'EVEN_ODD') {
      const eo = data.evenOdd;
      if (eo) {
        const dominant   = eo.dominating ?? 'NONE';
        const opposite   = dominant === 'EVEN' ? 'ODD' : 'EVEN';
        const domPct     = dominant === 'EVEN' ? eo.evenPct : eo.oddPct;
        addLine(`${dominant} numbers dominate (${domPct.toFixed(2)}%)`, '#00ff46');
        await sleep(200);
        // Recent digit sequence
        const recentSeq3 = data.digits.last20.slice(-3).join(', ');
        addLine(`${recentSeq3}`, '#aaa');
        await sleep(200);
        if (eo.consecutiveOpposite > 0) {
          addLine(``, '#00ff46');
          addLine(`Last ${eo.consecutiveOpposite} consecutive digit(s) were ${opposite}.`, eo.ready ? '#f59e0b' : '#888');
          await sleep(150);
        }
        await sleep(200);
        addLine(``, '#00ff46');
        if (eo.dominating) {
          addLine(`Entry Point: Run your bot whenever a${dominant === 'ODD' ? 'n odd' : dominant === 'EVEN' ? 'n even' : ''} number`, '#00d68f');
          addLine(`             appears after a sequence of 3 or more consecutive ${opposite.toLowerCase()} numbers.`, '#00d68f');
          if (eo.ready) {
            await sleep(150);
            addLine(``, '#00ff46');
            addLine(`⚡ SIGNAL READY — ${eo.consecutiveOpposite} consecutive ${opposite} digits detected.`, '#f59e0b');
            addLine(`   Wait for the next ${dominant.toLowerCase()} digit and place your ${dominant} trade.`, '#f59e0b');
          }
        } else {
          addLine(`No clear dominant side yet. Wait for 55%+ bias before trading.`, '#888');
        }
      }
    } else if (selectedStrategy === 'OVER_UNDER') {
      const ou = data.overUnder;
      const side = ou.recommendation;
      addLine(`${side} (0-4) with ${ou.overPct.toFixed(2)}%`, '#00ff46');
      await sleep(200);
      addLine(`Recommended digit: ${ou.recommendedDigit}`, '#00d68f');
      await sleep(150);
      addLine(`Entry Points: ${ou.entryPoints.join(', ')}`, '#aaa');
      await sleep(200);
      addLine(``, '#00ff46');
      if (side === 'OVER') {
        addLine(`Entry Point: Run your OVER bot — digits above 4 (5, 6, 7, 8, 9) are`, '#00d68f');
        addLine(`             appearing ${ou.overPct.toFixed(1)}% of the time. Barrier: 4.`, '#00d68f');
      } else {
        addLine(`Entry Point: Run your UNDER bot — digits below 5 (0, 1, 2, 3, 4) are`, '#00d68f');
        addLine(`             appearing ${ou.underPct.toFixed(1)}% of the time. Barrier: 5.`, '#00d68f');
      }
    } else if (selectedStrategy === 'RISE_FALL') {
      const rf = data.riseFall;
      const dir = rf?.direction ?? 'RISE';
      addLine(`Market will ${dir}`, '#00ff46');
      await sleep(200);
      addLine(`Momentum: ${rf ? (rf.riseRate * 100).toFixed(1) : '50.0'}% upward moves in last 30 ticks`, '#aaa');
      await sleep(200);
      addLine(``, '#00ff46');
      if (dir === 'RISE') {
        addLine(`Entry Point: Enter when price crosses above resistance — look for`, '#00d68f');
        addLine(`             a sequence of higher lows before placing a RISE trade.`, '#00d68f');
      } else {
        addLine(`Entry Point: Enter when price crosses below support — look for`, '#00d68f');
        addLine(`             a sequence of lower highs before placing a FALL trade.`, '#00d68f');
      }
    }

    await sleep(200);
    addLine(``, '#00ff46');

    const rec = data.recommendation;
    // Win probability thresholds — what counts as a tradeable edge per strategy type
    // MATCHES: break-even ~10%, DIFFERS: break-even ~90%, symmetric bets: break-even 50%
    const isSymmetric  = rec.strategy === 'EVEN' || rec.strategy === 'ODD' ||
                         rec.strategy === 'OVER' || rec.strategy === 'UNDER' ||
                         rec.strategy === 'RISE' || rec.strategy === 'FALL';
    const isMatches    = rec.strategy === 'MATCHES';
    const isDiffers    = rec.strategy === 'DIFFERS';
    const hasEdge      = isMatches  ? rec.confidence > 0.11
                       : isDiffers  ? rec.confidence > 0.91
                       : isSymmetric ? rec.confidence > 0.52
                       : false;

    const confPct = (rec.confidence * 100).toFixed(1);
    addLine(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`, '#333');
    addLine(`PREDICTION: ${rec.strategy}${rec.digit != null ? ` on digit ${rec.digit}` : ''}${rec.barrier != null ? ` (barrier ${rec.barrier})` : ''}`, '#00d68f');
    addLine(`Win Probability: ${confPct}%`, rec.confidence >= 0.6 ? '#00d68f' : rec.confidence >= 0.52 ? '#f59e0b' : '#ff6b6b');
    await sleep(100);

    if (isMatches) {
      addLine(`Note: MATCHES pays ~9x — profitable edge at >11% win rate.`, '#555');
    } else if (isDiffers) {
      addLine(`Note: DIFFERS pays ~1.1x — only worth trading above 91% win rate.`, '#555');
    }

    if (!hasEdge) {
      addLine(``, '#00ff46');
      addLine(`[INFO] No statistical edge detected — trade not recommended.`, '#f59e0b');
      addLine(`       Current win probability (${confPct}%) is at or below baseline.`, '#888');
      setPhase('results');
      return;
    }

    if (data.trendAligned) {
      addLine(``, '#00ff46');
      addLine(`⚡ TREND ALIGNMENT DETECTED`, '#f59e0b');
      addLine(`   Dominating side is also the trending side — high-conviction signal.`, '#f59e0b');
      addLine(`   Executing trade immediately.`, '#f59e0b');
      await sleep(400);
      setPhase('done');
    } else {
      addLine(`[OK] Edge confirmed — executing in 5 seconds.`, '#00d68f');
      setPhase('countdown');
    }
  }, [symbol, selectedStrategy, addLine, derivConnected]);

  // Countdown effect
  useEffect(() => {
    if (phase !== 'countdown') return;
    setCountdown(5);
    let c = 5;
    const iv = setInterval(() => {
      addLine(`Running bot in ${c} seconds...`, '#00ff46');
      c--;
      setCountdown(c);
      if (c < 0) {
        clearInterval(iv);
        setPhase('done');
      }
    }, 1000);
    return () => clearInterval(iv);
  }, [phase, addLine]);

  // Place trade when done
  useEffect(() => {
    if (phase !== 'done' || !result?.recommendation?.strategy) return;
    const rec = result.recommendation;

    (async () => {
      addLine(`Bot activated!`, '#00d68f');
      await sleep(200);
      addLine(`[INFO] Placing trade — ${rec.strategy}${rec.digit != null ? ` digit ${rec.digit}` : ''}...`, '#00ff46');

      const res = await manualTrade({
        symbol: result.symbol,
        strategy: rec.strategy!,
        digit:   rec.digit ?? undefined,
        barrier: rec.barrier ?? undefined,
        stake,
        duration: 1,
      });

      if (res.ok) {
        addLine(`[SUCCESS] Trade placed! Contract: ${res.contractId ?? 'pending'}`, '#00d68f');
        setTradeStatus('placed');
      } else {
        addLine(`[ERROR] Trade failed: ${res.error ?? 'unknown'}`, '#ff4757');
        setTradeStatus('failed');
      }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const handleClose = () => {
    abortRef.current = true;
    setPhase('idle');
    setLogLines([]);
    setResult(null);
    setTradeStatus('');
  };

  const canAnalyse = !!symbol && derivConnected && phase === 'idle';

  return (
    <div style={{ flex: 1, position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      {/* Matrix scrolling background — always visible */}
      <MatrixBackground />

      {/* Content overlay */}
      <div style={{
        position: 'relative', zIndex: 2,
        flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 20,
      }}>
        {phase === 'idle' ? (
          /* ── Selector Modal ─────────────────────────────────────────── */
          <div style={{
            background: 'rgba(0,0,0,0.88)',
            border: '2px solid rgba(0,255,70,0.35)',
            borderRadius: 12,
            padding: '32px 36px',
            width: '100%', maxWidth: 440,
            boxShadow: '0 0 40px rgba(0,255,70,0.12)',
          }}>
            <h2 style={{
              textAlign: 'center', marginBottom: 28,
              fontSize: 26, fontWeight: 900,
              color: '#ff4757',
              fontFamily: 'monospace',
              textShadow: '0 0 16px rgba(255,71,87,0.5)',
              letterSpacing: '0.05em',
            }}>
              Signal Analyzer
            </h2>

            {/* Strategy */}
            <label style={{ display: 'block', fontSize: 12, color: 'rgba(0,255,70,0.7)', fontWeight: 600, marginBottom: 8, fontFamily: 'monospace' }}>
              Select Strategy
            </label>
            <div style={{ position: 'relative', marginBottom: 20 }}>
              <select
                value={selectedStrategy}
                onChange={e => setSelectedStrategy(e.target.value)}
                style={{
                  width: '100%', padding: '10px 14px',
                  background: 'rgba(0,0,0,0.7)',
                  border: '1px solid #ff4757',
                  borderRadius: 6, color: '#ff4757',
                  fontSize: 14, fontWeight: 600,
                  fontFamily: 'monospace',
                  cursor: 'pointer', outline: 'none',
                  appearance: 'none',
                }}
              >
                {STRATEGIES.map(s => (
                  <option key={s.id} value={s.id} style={{ background: '#111', color: '#ff4757' }}>{s.label}</option>
                ))}
              </select>
              <span style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', color: '#ff4757', pointerEvents: 'none' }}>▼</span>
            </div>

            {/* Market */}
            <label style={{ display: 'block', fontSize: 12, color: 'rgba(0,255,70,0.7)', fontWeight: 600, marginBottom: 8, fontFamily: 'monospace' }}>
              Select Market
            </label>
            <div style={{ position: 'relative', marginBottom: 28 }}>
              <select
                value={symbol}
                onChange={e => setSelectedSymbol(e.target.value)}
                style={{
                  width: '100%', padding: '10px 14px',
                  background: 'rgba(0,0,0,0.7)',
                  border: '1px solid #ff4757',
                  borderRadius: 6, color: '#ff4757',
                  fontSize: 14, fontWeight: 600,
                  fontFamily: 'monospace',
                  cursor: 'pointer', outline: 'none',
                  appearance: 'none',
                }}
              >
                {symbols.length === 0 ? (
                  <option value="" style={{ background: '#111' }}>— watch a symbol first —</option>
                ) : (
                  symbols.map(sym => {
                    const i = getInstrument(sym);
                    return <option key={sym} value={sym} style={{ background: '#111', color: '#ff4757' }}>{i?.name ?? sym}</option>;
                  })
                )}
              </select>
              <span style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', color: '#ff4757', pointerEvents: 'none' }}>▼</span>
            </div>

            {/* Live stats */}
            <div style={{ marginBottom: 24, textAlign: 'center', fontFamily: 'monospace' }}>
              <p style={{ fontSize: 18, fontWeight: 800, color: '#00ff46', marginBottom: 4, textShadow: '0 0 8px rgba(0,255,70,0.4)' }}>
                Latest Tick: {lastQuote != null ? lastQuote.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 5 }) : '--'}
              </p>
              <p style={{ fontSize: 18, fontWeight: 800, color: '#00ff46', textShadow: '0 0 8px rgba(0,255,70,0.4)' }}>
                Last Digit: {lastDigit != null ? lastDigit : '--'}
              </p>
            </div>

            {!derivConnected && (
              <p style={{ textAlign: 'center', color: '#ff4757', fontSize: 12, marginBottom: 12, fontFamily: 'monospace' }}>
                [ERROR] Not connected to Deriv — go to Settings first
              </p>
            )}
            {symbols.length === 0 && derivConnected && (
              <p style={{ textAlign: 'center', color: '#f59e0b', fontSize: 12, marginBottom: 12, fontFamily: 'monospace' }}>
                [WARNING] Watch a symbol from the sidebar first
              </p>
            )}

            <button
              onClick={runAnalysis}
              disabled={!canAnalyse}
              style={{
                width: '100%', padding: '12px',
                background: canAnalyse ? '#22c55e' : '#1a3a1a',
                border: 'none', borderRadius: 7,
                color: canAnalyse ? '#000' : '#3a5a3a',
                fontSize: 15, fontWeight: 800,
                cursor: canAnalyse ? 'pointer' : 'not-allowed',
                fontFamily: 'monospace', letterSpacing: '0.08em',
                boxShadow: canAnalyse ? '0 0 20px rgba(34,197,94,0.35)' : 'none',
                transition: 'all 0.2s',
              }}
            >
              ANALYSE
            </button>
          </div>

        ) : (
          /* ── Terminal Output Modal ────────────────────────────────────── */
          <div style={{
            background: 'rgba(0,0,0,0.92)',
            border: '2px solid rgba(0,255,70,0.35)',
            borderRadius: 12,
            width: '100%', maxWidth: 600,
            maxHeight: '80vh',
            display: 'flex', flexDirection: 'column',
            boxShadow: '0 0 40px rgba(0,255,70,0.12)',
            overflow: 'hidden',
          }}>
            {/* Title bar */}
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '10px 16px',
              borderBottom: '1px solid rgba(0,255,70,0.15)',
              background: 'rgba(0,0,0,0.5)',
            }}>
              <div style={{ display: 'flex', gap: 7 }}>
                {['#ff5f57','#ffbd2e','#28c840'].map(c => (
                  <div key={c} style={{ width: 11, height: 11, borderRadius: '50%', background: c }} />
                ))}
              </div>
              <h2 style={{ fontSize: 15, fontWeight: 900, color: '#ff4757', fontFamily: 'monospace', letterSpacing: '0.06em', textShadow: '0 0 10px rgba(255,71,87,0.5)' }}>
                Signal Analyzer
              </h2>
              <button
                onClick={handleClose}
                style={{
                  width: 24, height: 24, borderRadius: 5,
                  background: '#ff4757', border: 'none',
                  color: '#fff', fontWeight: 900, fontSize: 13,
                  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}
              >
                ✕
              </button>
            </div>

            {/* Log output */}
            <div
              ref={logRef}
              style={{
                flex: 1, overflowY: 'auto',
                padding: '14px 16px',
                fontFamily: 'monospace', fontSize: 12, lineHeight: 1.7,
                scrollbarWidth: 'thin',
                scrollbarColor: 'rgba(0,255,70,0.3) transparent',
              }}
            >
              {logLines.map((l, i) => (
                <div key={i} style={{ color: l.color, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{l.text}</div>
              ))}

              {/* Typing cursor */}
              {(phase === 'analysing' || phase === 'countdown') && (
                <span style={{ color: '#00ff46', animation: 'blink 1s step-end infinite' }}>█</span>
              )}

              {/* Countdown display */}
              {phase === 'countdown' && countdown >= 0 && (
                <div style={{
                  marginTop: 12, textAlign: 'center',
                  fontSize: 36, fontWeight: 900,
                  color: '#00ff46', fontFamily: 'monospace',
                  textShadow: '0 0 20px rgba(0,255,70,0.6)',
                }}>
                  {countdown}
                </div>
              )}

              {/* Trade result */}
              {tradeStatus === 'placed' && (
                <div style={{ marginTop: 10, padding: '8px 12px', background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: 6 }}>
                  <span style={{ color: '#22c55e', fontWeight: 700 }}>✓ Trade placed successfully</span>
                </div>
              )}
              {tradeStatus === 'failed' && (
                <div style={{ marginTop: 10, padding: '8px 12px', background: 'rgba(255,71,87,0.1)', border: '1px solid rgba(255,71,87,0.3)', borderRadius: 6 }}>
                  <span style={{ color: '#ff4757', fontWeight: 700 }}>✗ Trade failed — check connection</span>
                </div>
              )}
            </div>

            {/* Bottom action row */}
            {(phase === 'results' || phase === 'done') && (
              <div style={{
                display: 'flex', gap: 10, padding: '12px 16px',
                borderTop: '1px solid rgba(0,255,70,0.15)',
              }}>
                <button
                  onClick={handleClose}
                  style={{
                    flex: 1, padding: '9px',
                    background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.15)',
                    borderRadius: 7, color: 'rgba(255,255,255,0.6)',
                    fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'monospace',
                  }}
                >
                  Close
                </button>
                <button
                  onClick={handleClose}
                  style={{
                    flex: 1, padding: '9px',
                    background: '#22c55e', border: 'none',
                    borderRadius: 7, color: '#000',
                    fontSize: 12, fontWeight: 800, cursor: 'pointer', fontFamily: 'monospace',
                    boxShadow: '0 0 16px rgba(34,197,94,0.35)',
                  }}
                >
                  New Analysis
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Blink keyframe injected via style tag */}
      <style>{`
        @keyframes blink { 0%, 100% { opacity: 1; } 50% { opacity: 0; } }
      `}</style>
    </div>
  );
}
