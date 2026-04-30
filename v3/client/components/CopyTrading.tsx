'use client';

import { useState, useEffect } from 'react';
import { useScanner } from '@/lib/scannerContext';
import type { LHFSignal, TradeRecord } from '@/lib/types';
import { getInstrument } from '@/lib/instruments';

const STRATEGY_COLOR: Record<string, string> = {
  MATCHES: '#00d68f', DIFFERS: '#8b5cf6', OVER: '#00c8ff', UNDER: '#ff4757',
};

function CopyCard({ sig, stake, onCopy }: {
  sig: LHFSignal;
  stake: number;
  onCopy: (sig: LHFSignal) => Promise<void>;
}) {
  const [state, setState] = useState<'idle' | 'placing' | 'placed'>('idle');
  const color = STRATEGY_COLOR[sig.strategy] || '#fff';
  const instr = getInstrument(sig.symbol);
  const pct = Math.round(sig.score * 100);

  const handleCopy = async () => {
    if (state !== 'idle') return;
    setState('placing');
    await onCopy(sig);
    setState('placed');
    setTimeout(() => setState('idle'), 8000);
  };

  return (
    <div style={{
      background: 'var(--surface)', border: `1px solid ${color}28`,
      borderRadius: 10, overflow: 'hidden',
    }}>
      <div style={{ height: 2, background: `linear-gradient(90deg, ${color}, transparent)` }} />
      <div style={{ padding: '12px 14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
              <span style={{
                fontSize: 9, fontWeight: 700, color,
                background: color + '18', border: `1px solid ${color}30`,
                borderRadius: 4, padding: '1px 6px',
              }}>{sig.strategy}</span>
              <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{instr?.shortName ?? sig.symbol}</span>
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#fff', lineHeight: 1.2 }}>{sig.title}</div>
          </div>
          <div style={{ textAlign: 'right', flexShrink: 0, marginLeft: 10 }}>
            <div style={{ fontSize: 18, fontWeight: 800, color, fontFamily: 'monospace' }}>{pct}%</div>
            <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>signal</div>
          </div>
        </div>

        <p style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5, marginBottom: 10 }}>
          {sig.simpleReason}
        </p>

        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          background: 'var(--surface-2)', border: '1px solid var(--border)',
          borderRadius: 7, padding: '6px 10px', marginBottom: 10, fontSize: 11,
        }}>
          <span style={{ color: 'var(--text-muted)' }}>
            {sig.strategy === 'MATCHES' ? `Digit ${sig.digit}` :
             sig.strategy === 'DIFFERS' ? `Not ${sig.digit}` :
             sig.strategy === 'OVER'    ? `Over ${sig.barrier ?? 4}` : `Under ${(sig.barrier ?? 4) + 1}`}
          </span>
          <span style={{ color: 'var(--text-muted)' }}>{sig.duration} tick{sig.duration !== 1 ? 's' : ''}</span>
          <span style={{ color: '#fff', fontWeight: 700 }}>${stake.toFixed(2)} stake</span>
        </div>

        {sig.outcome && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8,
            padding: '6px 10px', borderRadius: 7,
            background: sig.outcome.won ? 'rgba(0,214,143,0.1)' : 'rgba(255,71,87,0.1)',
            border: `1px solid ${sig.outcome.won ? 'rgba(0,214,143,0.25)' : 'rgba(255,71,87,0.25)'}`,
            fontSize: 11,
          }}>
            <span>{sig.outcome.won ? '✅' : '❌'}</span>
            <span style={{ color: sig.outcome.won ? '#00d68f' : '#ff4757', fontWeight: 700 }}>
              {sig.outcome.won ? 'Signal won!' : 'Signal lost.'}
            </span>
            <span style={{ color: 'var(--text-muted)', marginLeft: 'auto' }}>Actual: <strong style={{ color: '#fff' }}>{sig.outcome.actualDigit}</strong></span>
          </div>
        )}

        <button
          onClick={handleCopy}
          disabled={state === 'placing'}
          style={{
            width: '100%', padding: '9px',
            background: state === 'placed' ? 'rgba(0,214,143,0.15)' : state === 'placing' ? 'var(--surface-2)' : color + '18',
            border: `1px solid ${state === 'placed' ? 'rgba(0,214,143,0.4)' : color + '40'}`,
            borderRadius: 7, cursor: state === 'placing' ? 'wait' : 'pointer',
            fontSize: 12, fontWeight: 800,
            color: state === 'placed' ? '#00d68f' : color,
            transition: 'all 0.2s',
          }}
        >
          {state === 'placing' ? '⏳ Placing trade...' :
           state === 'placed'  ? '✓ Trade placed — watching for result...' :
           `📋 Copy This Trade ($${stake.toFixed(2)})`}
        </button>
      </div>
    </div>
  );
}

function TradeHistoryRow({ trade }: { trade: TradeRecord }) {
  const color = STRATEGY_COLOR[trade.strategy] || '#fff';
  const timeAgo = Math.round((Date.now() - trade.timestamp) / 1000);
  const timeStr = timeAgo < 60 ? `${timeAgo}s ago` : `${Math.round(timeAgo / 60)}m ago`;

  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '8px 12px',
      background: 'var(--surface)', border: '1px solid var(--border)',
      borderRadius: 8, fontSize: 11,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 14 }}>{trade.won ? '✅' : '❌'}</span>
        <div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span style={{ color, fontWeight: 700, fontSize: 10 }}>{trade.strategy}</span>
            <span style={{ color: 'var(--text-muted)' }}>{trade.symbol}</span>
            {trade.digit !== undefined && <span style={{ color: '#fff' }}>· {trade.digit}</span>}
          </div>
          <div style={{ color: 'var(--text-muted)', fontSize: 10, marginTop: 1 }}>{timeStr}</div>
        </div>
      </div>
      <div style={{ textAlign: 'right' }}>
        <div style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: 13, color: trade.profit >= 0 ? '#00d68f' : '#ff4757' }}>
          {trade.profit >= 0 ? '+' : ''}${trade.profit.toFixed(2)}
        </div>
        <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 1 }}>
          ${trade.stake.toFixed(2)} stake · {trade.source}
        </div>
      </div>
    </div>
  );
}

export default function CopyTrading() {
  const { lhfSignals, tradeHistory, manualTrade, derivConnected } = useScanner();
  const [stake, setStake] = useState(1);
  const [error, setError] = useState('');

  const topLHF = [...lhfSignals.values()].sort((a, b) => b.score - a.score).slice(0, 6);
  const recentTrades = tradeHistory.slice(0, 15);

  const handleCopy = async (sig: LHFSignal) => {
    setError('');
    const result = await manualTrade({
      symbol: sig.symbol, strategy: sig.strategy,
      digit: sig.digit, barrier: sig.barrier,
      stake, duration: sig.duration || 1,
    });
    if (!result.ok) setError(result.error || 'Trade failed');
  };

  if (!derivConnected) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12 }}>
        <div style={{ fontSize: 36 }}>🔌</div>
        <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>Connect to Deriv to copy trades</p>
      </div>
    );
  }

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: 16 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 16, alignItems: 'start' }}>

        {/* Left: Available signals to copy */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <div>
              <h3 style={{ fontSize: 13, fontWeight: 800, color: '#fff' }}>📋 Available to Copy</h3>
              <p style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
                One-click to replicate any live signal as a manual trade
              </p>
            </div>

            {/* Stake control */}
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>Stake $</span>
              <input
                type="number" min={0.35} step={0.5} value={stake}
                onChange={e => setStake(Number(e.target.value))}
                style={{
                  width: 64, padding: '5px 8px', fontFamily: 'monospace',
                  background: 'var(--surface-2)', border: '1px solid var(--border)',
                  borderRadius: 7, color: '#fff', fontSize: 13, fontWeight: 700,
                }}
              />
            </label>
          </div>

          {error && (
            <div style={{
              marginBottom: 10, padding: '8px 12px', background: 'rgba(255,71,87,0.1)',
              border: '1px solid rgba(255,71,87,0.3)', borderRadius: 8, fontSize: 12, color: '#ff4757',
            }}>
              ⚠ {error}
            </div>
          )}

          {topLHF.length === 0 ? (
            <div style={{
              background: 'var(--surface)', border: '1px solid var(--border)',
              borderRadius: 10, padding: '24px', textAlign: 'center',
            }}>
              <div style={{ fontSize: 28, marginBottom: 8 }}>🔍</div>
              <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Scanning for signals…<br />Watch an instrument in the sidebar first.
              </p>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
              {topLHF.map(sig => (
                <CopyCard key={sig.id} sig={sig} stake={stake} onCopy={handleCopy} />
              ))}
            </div>
          )}
        </div>

        {/* Right: Trade history */}
        <div style={{ position: 'sticky', top: 0 }}>
          <h3 style={{ fontSize: 13, fontWeight: 800, color: '#fff', marginBottom: 4 }}>⏱ Trade History</h3>
          <p style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 12 }}>
            Results appear here when contracts settle
          </p>

          {recentTrades.length === 0 ? (
            <div style={{
              background: 'var(--surface)', border: '1px solid var(--border)',
              borderRadius: 10, padding: '20px', textAlign: 'center',
            }}>
              <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>No trades yet</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {recentTrades.map((t, i) => <TradeHistoryRow key={t.id + i} trade={t} />)}
            </div>
          )}

          {/* Quick stats */}
          {recentTrades.length > 0 && (() => {
            const manuals = tradeHistory.filter(t => t.source === 'manual');
            const wins = manuals.filter(t => t.won).length;
            const pnl = manuals.reduce((a, t) => a + t.profit, 0);
            return (
              <div style={{
                marginTop: 12, padding: '10px 12px',
                background: 'var(--surface-2)', border: '1px solid var(--border)',
                borderRadius: 8,
              }}>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 4 }}>YOUR COPY STATS</div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                  <span style={{ color: 'var(--text-muted)' }}>{manuals.length} copies</span>
                  <span style={{ color: wins / (manuals.length || 1) >= 0.6 ? '#00d68f' : '#ff4757', fontWeight: 700 }}>
                    {manuals.length > 0 ? Math.round(wins / manuals.length * 100) : 0}% win rate
                  </span>
                  <span style={{ fontWeight: 800, fontFamily: 'monospace', color: pnl >= 0 ? '#00d68f' : '#ff4757' }}>
                    {pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}
                  </span>
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
