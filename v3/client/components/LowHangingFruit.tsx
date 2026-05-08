'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useScanner } from '@/lib/scannerContext';
import type { LHFSignal } from '@/lib/types';
import { getInstrument } from '@/lib/instruments';

const WINDOW_SECS = 30;

const STRATEGY_META = {
  MATCHES: { color: '#00d68f', label: 'MATCHES' },
  DIFFERS: { color: '#8b5cf6', label: 'DIFFERS' },
  OVER:    { color: '#00c8ff', label: 'OVER'    },
  UNDER:   { color: '#ff4757', label: 'UNDER'   },
  EVEN:    { color: '#f59e0b', label: 'EVEN'    },
  ODD:     { color: '#ec4899', label: 'ODD'     },
};

function CountdownRing({ seconds, total }: { seconds: number; total: number }) {
  const r = 22;
  const circ = 2 * Math.PI * r;
  const pct = seconds / total;
  const color = seconds > 15 ? '#00d68f' : seconds > 8 ? '#ffaa00' : '#ff4757';

  return (
    <div style={{ position: 'relative', width: 56, height: 56, flexShrink: 0 }}>
      <svg width={56} height={56} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={28} cy={28} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={3} />
        <circle
          cx={28} cy={28} r={r} fill="none"
          stroke={color} strokeWidth={3}
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - pct)}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 1s linear, stroke 0.5s' }}
        />
      </svg>
      <div style={{
        position: 'absolute', inset: 0,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      }}>
        <span style={{ fontSize: 15, fontWeight: 800, color, lineHeight: 1, fontFamily: 'monospace' }}>{seconds}</span>
        <span style={{ fontSize: 8, color: 'var(--text-muted)', marginTop: 1 }}>secs</span>
      </div>
    </div>
  );
}

function OutcomeBadge({ won, actual }: { won: boolean; actual: number }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 8,
      background: won ? 'rgba(0,214,143,0.1)' : 'rgba(255,71,87,0.1)',
      border: `1px solid ${won ? 'rgba(0,214,143,0.3)' : 'rgba(255,71,87,0.3)'}`,
      borderRadius: 8, padding: '7px 12px',
    }}>
      <span style={{ fontSize: 18 }}>{won ? '✅' : '❌'}</span>
      <div>
        <div style={{ fontSize: 13, fontWeight: 700, color: won ? '#00d68f' : '#ff4757' }}>
          {won ? 'Correct!' : 'Missed this time.'}
        </div>
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>
          Actual digit: <strong style={{ color: '#fff' }}>{actual}</strong>
        </div>
      </div>
    </div>
  );
}

function ScoreBar({ score }: { score: number }) {
  const pct = Math.round(score * 100);
  const color = pct >= 80 ? '#00d68f' : pct >= 65 ? '#ffaa00' : '#4f8ef7';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
      <div style={{ flex: 1, height: 4, background: 'var(--surface-3)', borderRadius: 2, overflow: 'hidden' }}>
        <div style={{
          height: '100%', width: `${pct}%`,
          background: `linear-gradient(90deg, ${color}80, ${color})`,
          borderRadius: 2, transition: 'width 0.5s ease',
        }} />
      </div>
      <span style={{ fontSize: 11, fontWeight: 800, color, fontFamily: 'monospace', flexShrink: 0 }}>
        {pct}% signal
      </span>
    </div>
  );
}

function LHFCard({ sig, rank }: { sig: LHFSignal; rank: number }) {
  const [secsLeft, setSecsLeft] = useState(WINDOW_SECS);
  const [placed, setPlaced] = useState(false);
  const [expanded, setExpanded] = useState(rank === 0); // first card open by default
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const meta = STRATEGY_META[sig.strategy];

  useEffect(() => {
    setSecsLeft(WINDOW_SECS);
    setPlaced(false);

    timerRef.current = setInterval(() => setSecsLeft(s => Math.max(s - 1, 0)), 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [sig.id]);

  useEffect(() => {
    if (secsLeft === 0 && timerRef.current) clearInterval(timerRef.current);
  }, [secsLeft]);

  const expired = secsLeft === 0;
  const hasOutcome = !!sig.outcome;

  return (
    <div style={{
      background: 'var(--surface)',
      border: `1px solid ${meta.color}33`,
      borderRadius: 12,
      overflow: 'hidden',
      marginBottom: 10,
      boxShadow: rank === 0 ? `0 4px 24px ${meta.color}14` : 'none',
    }}>
      <div style={{ height: 2, background: `linear-gradient(90deg, ${meta.color}, transparent)` }} />

      {/* Card header — always visible, click to expand */}
      <div
        onClick={() => setExpanded(v => !v)}
        style={{
          padding: '12px 14px',
          display: 'flex', alignItems: 'center', gap: 10,
          cursor: 'pointer',
        }}
      >
        {/* Rank badge */}
        <div style={{
          width: 22, height: 22, borderRadius: '50%', flexShrink: 0,
          background: meta.color + '20', border: `1px solid ${meta.color}50`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 11, fontWeight: 800, color: meta.color,
        }}>
          {rank + 1}
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
            <span style={{
              fontSize: 9, fontWeight: 700, letterSpacing: '0.07em',
              background: meta.color + '18', color: meta.color,
              border: `1px solid ${meta.color}30`, borderRadius: 4,
              padding: '1px 6px',
            }}>
              {meta.label}
            </span>
            <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
              {getInstrument(sig.symbol)?.shortName ?? sig.symbol}
            </span>
            {hasOutcome && (
              <span style={{ fontSize: 12 }}>{sig.outcome!.won ? '✅' : '❌'}</span>
            )}
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', lineHeight: 1.2 }}>
            {sig.title}
          </div>
        </div>

        {/* Right: timer or outcome icon + chevron */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {!hasOutcome && !expired && <CountdownRing seconds={secsLeft} total={WINDOW_SECS} />}
          {(hasOutcome || expired) && (
            <div style={{
              width: 36, height: 36, borderRadius: '50%', display: 'flex',
              alignItems: 'center', justifyContent: 'center', fontSize: 18,
              background: hasOutcome
                ? (sig.outcome!.won ? 'rgba(0,214,143,0.15)' : 'rgba(255,71,87,0.15)')
                : 'rgba(100,100,100,0.1)',
            }}>
              {hasOutcome ? (sig.outcome!.won ? '✅' : '❌') : '⏰'}
            </div>
          )}
          <span style={{ fontSize: 12, color: 'var(--text-muted)', transition: 'transform 0.2s', transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)' }}>▾</span>
        </div>
      </div>

      {/* Expanded content */}
      {expanded && (
        <div style={{ padding: '0 14px 14px' }}>
          <ScoreBar score={sig.score} />

          {/* Stats line */}
          <div style={{
            background: 'var(--surface-2)', border: '1px solid var(--border)',
            borderRadius: 7, padding: '6px 10px', marginBottom: 10,
            fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5,
          }}>
            📊 {sig.statsLine}
          </div>

          {/* Simple reason */}
          <p style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.55, marginBottom: 10 }}>
            {sig.simpleReason}
          </p>

          {/* Outcome */}
          {hasOutcome && (
            <div style={{ marginBottom: 10 }}>
              <OutcomeBadge won={sig.outcome!.won} actual={sig.outcome!.actualDigit} />
            </div>
          )}

          {/* Steps — hide when expired or outcome shown */}
          {!hasOutcome && !expired && (
            <div style={{ marginBottom: 12 }}>
              <p style={{
                fontSize: 9, fontWeight: 700, letterSpacing: '0.1em',
                color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 8,
              }}>
                Step-by-step — {secsLeft}s left
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {sig.steps.map((step, i) => (
                  <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                    <span style={{
                      width: 20, height: 20, borderRadius: '50%', flexShrink: 0,
                      background: meta.color + '20', border: `1px solid ${meta.color}40`,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 10, fontWeight: 800, color: meta.color,
                    }}>
                      {i + 1}
                    </span>
                    <span style={{ fontSize: 12, color: '#fff', lineHeight: 1.4, paddingTop: 2 }}>
                      {step}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Expired state */}
          {expired && !hasOutcome && (
            <div style={{ textAlign: 'center', padding: '10px 0', marginBottom: 8, color: 'var(--text-muted)', fontSize: 12 }}>
              ⏰ Window closed — waiting for next signal…
            </div>
          )}

          {/* CTA */}
          {!expired && !hasOutcome && (
            <button
              onClick={e => { e.stopPropagation(); setPlaced(!placed); }}
              style={{
                width: '100%', padding: '10px',
                background: placed ? meta.color + '22' : meta.color,
                border: `1px solid ${meta.color}`,
                borderRadius: 8, cursor: 'pointer',
                fontSize: 13, fontWeight: 800,
                color: placed ? meta.color : '#000',
                transition: 'all 0.2s',
              }}
            >
              {placed ? '✓ Trade placed — waiting for result…' : '✅ I placed this trade'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function LowHangingFruit() {
  const { lhfSignals, watchedSymbols, derivConnected } = useScanner();

  const topSignals = useMemo(() => {
    return [...lhfSignals.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
  }, [lhfSignals]);

  if (!derivConnected || watchedSymbols.size === 0) return null;

  return (
    <div style={{
      width: 320, flexShrink: 0,
      borderLeft: '1px solid var(--border)',
      overflowY: 'auto', padding: 14,
    }}>
      <div style={{ marginBottom: 12 }}>
        <h2 style={{ fontSize: 13, fontWeight: 800, color: '#fff', marginBottom: 2 }}>
          🍋 Low Hanging Fruit
        </h2>
        <p style={{ fontSize: 10, color: 'var(--text-muted)', lineHeight: 1.4 }}>
          Clearest trades right now — tap any card to expand step-by-step guide.
        </p>
      </div>

      {topSignals.length > 0 ? (
        topSignals.map((sig, i) => (
          <LHFCard key={sig.id} sig={sig} rank={i} />
        ))
      ) : (
        <div style={{
          background: 'var(--surface)', border: '1px solid var(--border)',
          borderRadius: 10, padding: '20px 16px', textAlign: 'center',
        }}>
          <div style={{ fontSize: 28, marginBottom: 8 }}>🔍</div>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Scanning for clear opportunities…<br />
            Usually appears after 30–50 ticks.
          </p>
        </div>
      )}

      {/* Recent outcomes */}
      {[...lhfSignals.values()].filter(s => s.outcome).length > 0 && (
        <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
          <p style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 8 }}>
            Recent outcomes
          </p>
          {[...lhfSignals.values()]
            .filter(s => s.outcome)
            .sort((a, b) => (b.outcome!.resolvedAt ?? 0) - (a.outcome!.resolvedAt ?? 0))
            .slice(0, 6)
            .map(s => (
              <div key={s.id + '-out'} style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '5px 0', borderBottom: '1px solid var(--border)', fontSize: 11,
              }}>
                <span style={{ color: 'var(--text-muted)' }}>
                  {s.title.replace(/🔥 /, '')}
                  <span style={{ color: '#fff', marginLeft: 4 }}>({getInstrument(s.symbol)?.shortName ?? s.symbol})</span>
                </span>
                <span style={{ fontWeight: 700, fontSize: 12, color: s.outcome!.won ? '#00d68f' : '#ff4757' }}>
                  {s.outcome!.won ? '✅ WIN' : '❌ LOSS'}
                </span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
