'use client';

import { useState, useMemo } from 'react';
import { useScanner } from '@/lib/scannerContext';
import { INSTRUMENTS, getInstrument } from '@/lib/instruments';

const EVEN_COLOR = '#3b82f6';  // blue — matches screenshot
const ODD_COLOR  = '#ef4444';  // red — matches screenshot
const EVEN_SOFT  = 'rgba(59,130,246,0.15)';
const ODD_SOFT   = 'rgba(239,68,68,0.15)';

// Signal strength thresholds
const SIGNAL_LEVELS = [
  { label: 'Strong',   color: '#22c55e', min: 65 },
  { label: 'Moderate', color: '#f59e0b', min: 55 },
  { label: 'Weak',     color: '#ef4444', min: 0  },
];

function signalLevel(pct: number) {
  return SIGNAL_LEVELS.find(l => pct >= l.min) ?? SIGNAL_LEVELS[2];
}

function Card({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{
      background: 'var(--surface-2, rgba(255,255,255,0.03))',
      border: '1px solid var(--border)',
      borderRadius: 10,
      padding: '16px 18px',
      ...style,
    }}>
      {children}
    </div>
  );
}

function SectionTitle({ icon, title }: { icon: string; title: string }) {
  return (
    <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
      <span>{icon}</span>{title}
    </p>
  );
}

export default function EvenOddScanner() {
  const {
    watchedSymbols, evenOddStats, recentDigits, lastQuotes,
    eoBotStatus, startEOBot, stopEOBot, derivConnected,
  } = useScanner();

  const symbols = [...watchedSymbols];
  const [selectedSymbol, setSelectedSymbol] = useState<string>('');
  const [stake, setStake] = useState('1');
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');

  // Pick first watched symbol if none selected yet
  const symbol = selectedSymbol || symbols[0] || '';
  const stat = symbol ? evenOddStats.get(symbol) : undefined;
  const digits = symbol ? (recentDigits.get(symbol) ?? []) : [];
  const quote  = symbol ? lastQuotes.get(symbol) : undefined;
  const instr  = symbol ? getInstrument(symbol) : undefined;

  // Even/Odd counts from stat (convert % back to counts)
  const sampleSize = stat?.sampleSize ?? 100;
  const evenCount  = stat ? Math.round(stat.evenPct / 100 * sampleSize) : 0;
  const oddCount   = stat ? sampleSize - evenCount : 0;

  // Pattern: last 20 digits displayed as bubbles
  const patternDigits = digits.slice(-20);

  // Domination signal level
  const domPct  = stat?.strength ?? 0;
  const sigLevel = signalLevel(domPct);

  const handleStart = async () => {
    setError('');
    setStarting(true);
    try { await startEOBot(Number(stake) || 1); }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
    finally { setStarting(false); }
  };

  const s = eoBotStatus?.session;
  const winRate = s && s.trades > 0 ? Math.round(s.wins / s.trades * 100) : null;
  const pnlPos  = !s || s.pnl >= 0;

  if (symbols.length === 0) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 10, padding: 24 }}>
        <span style={{ fontSize: 32 }}>⚖️</span>
        <p style={{ color: 'var(--text-muted)', fontSize: 13, textAlign: 'center' }}>
          No instruments watched.<br />Add symbols from the sidebar to begin.
        </p>
      </div>
    );
  }

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>

      {/* ── Controls ─────────────────────────────────────────────────────── */}
      <Card>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
          <div>
            <label style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: 6 }}>
              Synthetic Market
            </label>
            <select
              value={symbol}
              onChange={e => setSelectedSymbol(e.target.value)}
              style={{
                width: '100%', padding: '8px 10px',
                background: 'rgba(255,255,255,0.05)',
                border: '1px solid var(--border)', borderRadius: 7,
                color: '#fff', fontSize: 13, cursor: 'pointer',
                outline: 'none',
              }}
            >
              {symbols.map(sym => {
                const i = getInstrument(sym);
                return <option key={sym} value={sym} style={{ background: '#1a1a2e' }}>{i?.name ?? sym}</option>;
              })}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: 6 }}>
              Trade Type
            </label>
            <div style={{
              padding: '8px 10px', background: 'rgba(255,255,255,0.05)',
              border: '1px solid var(--border)', borderRadius: 7,
              color: '#fff', fontSize: 13,
            }}>
              Even / Odd
            </div>
          </div>
        </div>
        <div>
          <label style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: 6 }}>
            Analysis Window
          </label>
          <div style={{
            padding: '8px 10px', background: 'rgba(255,255,255,0.05)',
            border: '1px solid var(--border)', borderRadius: 7,
            color: 'var(--text-muted)', fontSize: 13,
          }}>
            Last <span style={{ color: '#fff', fontWeight: 600 }}>{sampleSize}</span> ticks
            {stat && (
              <span style={{ marginLeft: 8, fontSize: 11 }}>
                · {stat.tickCount < 100 ? `collecting (${stat.tickCount}/100)` : 'live'}
              </span>
            )}
          </div>
        </div>
      </Card>

      {/* ── Current Price + Counts ───────────────────────────────────────── */}
      <Card>
        <p style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.1em', marginBottom: 6 }}>
          CURRENT PRICE
        </p>
        <p style={{ fontSize: 32, fontWeight: 800, color: 'var(--cyan)', marginBottom: 16, fontVariantNumeric: 'tabular-nums' }}>
          {quote != null ? quote.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 5 }) : '—'}
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div style={{
            background: EVEN_SOFT, border: `1px solid ${EVEN_COLOR}30`,
            borderRadius: 8, padding: '10px 14px', textAlign: 'center',
          }}>
            <p style={{ fontSize: 11, color: EVEN_COLOR, fontWeight: 600, marginBottom: 4 }}>Even</p>
            <p style={{ fontSize: 28, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>{evenCount}</p>
            <p style={{ fontSize: 10, color: 'var(--text-muted)' }}>{stat?.evenPct ?? '—'}%</p>
          </div>
          <div style={{
            background: ODD_SOFT, border: `1px solid ${ODD_COLOR}30`,
            borderRadius: 8, padding: '10px 14px', textAlign: 'center',
          }}>
            <p style={{ fontSize: 11, color: ODD_COLOR, fontWeight: 600, marginBottom: 4 }}>Odd</p>
            <p style={{ fontSize: 28, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>{oddCount}</p>
            <p style={{ fontSize: 10, color: 'var(--text-muted)' }}>{stat?.oddPct ?? '—'}%</p>
          </div>
        </div>
      </Card>

      {/* ── Even/Odd Pattern ─────────────────────────────────────────────── */}
      <Card>
        <SectionTitle icon="⊞" title="Even/Odd Pattern" />
        {patternDigits.length === 0 ? (
          <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Waiting for ticks…</p>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {patternDigits.map((d, i) => {
              const isEven = d % 2 === 0;
              const isLast = i === patternDigits.length - 1;
              return (
                <div key={i} style={{
                  width: 34, height: 34, borderRadius: '50%',
                  background: isEven ? EVEN_COLOR : ODD_COLOR,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 11, fontWeight: 800, color: '#fff',
                  boxShadow: isLast ? `0 0 10px ${isEven ? EVEN_COLOR : ODD_COLOR}80` : 'none',
                  border: isLast ? `2px solid ${isEven ? EVEN_COLOR : ODD_COLOR}` : '2px solid transparent',
                  transition: 'all 0.2s',
                  opacity: 0.6 + (i / patternDigits.length) * 0.4,
                }}>
                  {isEven ? 'E' : 'O'}
                </div>
              );
            })}
          </div>
        )}
        {stat && stat.consecutiveOpposite >= 2 && stat.dominating && (
          <div style={{
            marginTop: 10, padding: '6px 10px',
            background: stat.ready ? `rgba(245,158,11,0.1)` : 'rgba(255,255,255,0.04)',
            border: `1px solid ${stat.ready ? 'rgba(245,158,11,0.3)' : 'var(--border)'}`,
            borderRadius: 6, fontSize: 11,
            color: stat.ready ? '#f59e0b' : 'var(--text-muted)',
          }}>
            {stat.consecutiveOpposite}× consecutive {stat.dominating === 'EVEN' ? 'ODD' : 'EVEN'} digits
            {stat.ready && ' — entry condition met'}
          </div>
        )}
      </Card>

      {/* ── Probability Analysis ─────────────────────────────────────────── */}
      <Card>
        <SectionTitle icon="▦" title="Probability Analysis" />
        {stat ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {/* Even bar */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                <span style={{ fontSize: 12, color: EVEN_COLOR, fontWeight: 600 }}>Even</span>
                <span style={{ fontSize: 12, color: '#fff', fontWeight: 700 }}>{stat.evenPct}%</span>
              </div>
              <div style={{ height: 36, background: 'rgba(255,255,255,0.05)', borderRadius: 5, overflow: 'hidden', position: 'relative' }}>
                <div style={{
                  width: `${stat.evenPct}%`, height: '100%',
                  background: EVEN_COLOR,
                  borderRadius: 5,
                  transition: 'width 0.5s ease',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  {stat.evenPct >= 15 && (
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>{stat.evenPct}%</span>
                  )}
                </div>
              </div>
            </div>
            {/* Odd bar */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                <span style={{ fontSize: 12, color: ODD_COLOR, fontWeight: 600 }}>Odd</span>
                <span style={{ fontSize: 12, color: '#fff', fontWeight: 700 }}>{stat.oddPct}%</span>
              </div>
              <div style={{ height: 36, background: 'rgba(255,255,255,0.05)', borderRadius: 5, overflow: 'hidden' }}>
                <div style={{
                  width: `${stat.oddPct}%`, height: '100%',
                  background: ODD_COLOR,
                  borderRadius: 5,
                  transition: 'width 0.5s ease',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  {stat.oddPct >= 15 && (
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>{stat.oddPct}%</span>
                  )}
                </div>
              </div>
            </div>
            {/* Dominant summary */}
            {stat.dominating && (
              <div style={{
                marginTop: 4, display: 'flex', alignItems: 'center', gap: 8, fontSize: 12,
                color: 'var(--text-muted)',
              }}>
                <span>Dominant:</span>
                <span style={{
                  fontWeight: 700,
                  color: stat.dominating === 'EVEN' ? EVEN_COLOR : ODD_COLOR,
                  background: stat.dominating === 'EVEN' ? EVEN_SOFT : ODD_SOFT,
                  padding: '2px 8px', borderRadius: 4,
                }}>{stat.dominating}</span>
                {stat.trending && (
                  <span style={{ color: stat.dominating === 'EVEN' ? EVEN_COLOR : ODD_COLOR, fontSize: 11 }}>
                    ↑ +{stat.trendDelta}% (growing)
                  </span>
                )}
              </div>
            )}
          </div>
        ) : (
          <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Collecting data…</p>
        )}
      </Card>

      {/* ── Signal Strength Guide ────────────────────────────────────────── */}
      <Card>
        <SectionTitle icon="📖" title="Trading Probability Guide" />
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr>
                {['Pattern', 'Even/Odd %', 'Signal', 'Action'].map(h => (
                  <th key={h} style={{
                    padding: '8px 12px', textAlign: 'left',
                    background: 'rgba(255,255,255,0.06)',
                    color: 'var(--text-muted)', fontWeight: 600,
                    borderBottom: '1px solid var(--border)',
                    whiteSpace: 'nowrap',
                  }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                { pattern: 'Strong Signal',   range: 'Above 65%', color: '#22c55e', action: 'High confidence — trade with full stake' },
                { pattern: 'Moderate Signal', range: '55 – 65%',  color: '#f59e0b', action: 'Wait for 3+ consecutive opposite digits'  },
                { pattern: 'Weak / No Bias',  range: 'Below 55%', color: '#ef4444', action: 'Skip — distribution too close to 50/50'   },
              ].map((row, i) => (
                <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <td style={{ padding: '9px 12px', color: row.color, fontWeight: 600 }}>{row.pattern}</td>
                  <td style={{ padding: '9px 12px', color: '#fff', fontVariantNumeric: 'tabular-nums' }}>{row.range}</td>
                  <td style={{ padding: '9px 12px' }}>
                    <span style={{
                      fontSize: 10, fontWeight: 700,
                      background: row.color + '18',
                      color: row.color,
                      border: `1px solid ${row.color}40`,
                      borderRadius: 4, padding: '2px 7px',
                    }}>
                      {row.pattern.split(' ')[0].toUpperCase()}
                    </span>
                  </td>
                  <td style={{ padding: '9px 12px', color: 'var(--text-muted)', fontSize: 11 }}>{row.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Live signal assessment */}
        {stat?.dominating && (
          <div style={{
            marginTop: 14, padding: '10px 14px',
            background: sigLevel.color + '10',
            border: `1px solid ${sigLevel.color}35`,
            borderRadius: 8,
            display: 'flex', alignItems: 'center', gap: 10,
          }}>
            <span style={{
              fontSize: 10, fontWeight: 800, letterSpacing: '0.06em',
              background: sigLevel.color + '20', color: sigLevel.color,
              border: `1px solid ${sigLevel.color}50`,
              borderRadius: 4, padding: '2px 7px', whiteSpace: 'nowrap',
            }}>{sigLevel.label.toUpperCase()}</span>
            <span style={{ fontSize: 12, color: '#fff' }}>
              <span style={{ color: stat.dominating === 'EVEN' ? EVEN_COLOR : ODD_COLOR, fontWeight: 700 }}>
                {stat.dominating}
              </span>{' '}
              is dominating at{' '}
              <span style={{ color: sigLevel.color, fontWeight: 700 }}>{stat.strength}%</span>
              {stat.ready
                ? ' · 3+ opposite digits seen — ready to enter'
                : stat.consecutiveOpposite > 0
                ? ` · ${stat.consecutiveOpposite} opposite in a row, waiting for ${3 - stat.consecutiveOpposite} more`
                : ' · waiting for entry pattern'
              }
            </span>
          </div>
        )}
      </Card>

      {/* ── Auto-Trade ───────────────────────────────────────────────────── */}
      <Card>
        <SectionTitle icon="🤖" title="Auto-Trade" />
        <p style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 14, lineHeight: 1.6 }}>
          Fires when: dominant side ≥ 55% · 3+ consecutive opposite digits · reversal digit appears.
          <br />
          <span style={{ color: '#ff4757', fontWeight: 600 }}>Auto-stops after 2 consecutive losses.</span>
        </p>

        {eoBotStatus?.running ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* Session stats grid */}
            {s && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                {[
                  { label: 'Trades', value: s.trades, color: '#fff' },
                  { label: 'Win Rate', value: winRate !== null ? `${winRate}%` : '—', color: winRate !== null && winRate >= 50 ? '#22c55e' : '#ef4444' },
                  { label: 'P&L', value: `${s.pnl >= 0 ? '+' : ''}${s.pnl.toFixed(2)}`, color: pnlPos ? '#22c55e' : '#ef4444' },
                  { label: 'Loss Streak', value: `${s.consecutiveLosses}/2`, color: s.consecutiveLosses > 0 ? '#ef4444' : 'var(--text-muted)' },
                ].map(st => (
                  <div key={st.label} style={{
                    background: 'rgba(255,255,255,0.04)', border: '1px solid var(--border)',
                    borderRadius: 7, padding: '8px 10px', textAlign: 'center',
                  }}>
                    <p style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 3 }}>{st.label}</p>
                    <p style={{ fontSize: 16, fontWeight: 700, color: st.color, fontVariantNumeric: 'tabular-nums' }}>{st.value}</p>
                  </div>
                ))}
              </div>
            )}
            <button
              onClick={stopEOBot}
              style={{
                width: '100%', padding: '10px', cursor: 'pointer',
                background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.35)',
                borderRadius: 8, color: '#ef4444', fontSize: 13, fontWeight: 600,
              }}>
              Stop Auto-Trade
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {/* Last session result */}
            {eoBotStatus && s && s.trades > 0 && (
              <div style={{
                padding: '8px 12px', background: 'rgba(255,255,255,0.04)',
                border: '1px solid var(--border)', borderRadius: 7, fontSize: 12,
                color: 'var(--text-muted)',
              }}>
                Last session: {s.wins}W / {s.losses}L ·{' '}
                P&L <span style={{ color: pnlPos ? '#22c55e' : '#ef4444', fontWeight: 600 }}>
                  {s.pnl >= 0 ? '+' : ''}{s.pnl.toFixed(2)}
                </span>
              </div>
            )}
            {error && (
              <p style={{ fontSize: 12, color: '#ef4444', background: 'rgba(239,68,68,0.08)', padding: '6px 10px', borderRadius: 6 }}>{error}</p>
            )}
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
              <div style={{ flex: 1 }}>
                <label style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: 5 }}>
                  Stake per trade
                </label>
                <input
                  type="number" min="0.35" step="0.5" value={stake}
                  onChange={e => setStake(e.target.value)}
                  style={{
                    width: '100%', padding: '8px 10px',
                    background: 'rgba(255,255,255,0.05)',
                    border: '1px solid var(--border)', borderRadius: 7,
                    color: '#fff', fontSize: 13, outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
              <button
                onClick={handleStart}
                disabled={starting || !derivConnected || symbols.length === 0}
                style={{
                  padding: '8px 24px', cursor: 'pointer',
                  background: 'rgba(59,130,246,0.15)', border: '1px solid rgba(59,130,246,0.4)',
                  borderRadius: 7, color: EVEN_COLOR, fontSize: 13, fontWeight: 600,
                  opacity: (starting || !derivConnected) ? 0.4 : 1,
                  whiteSpace: 'nowrap',
                }}>
                {starting ? 'Starting…' : 'Start Auto-Trade'}
              </button>
            </div>
          </div>
        )}
      </Card>

    </div>
  );
}
