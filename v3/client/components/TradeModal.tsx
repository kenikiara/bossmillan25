'use client';

import { useEffect } from 'react';
import type { Signal } from '@/lib/types';
import { getInstrument } from '@/lib/instruments';

interface Props { signal: Signal; onClose: () => void; }

const CONTRACT: Record<Signal['strategy'], string> = {
  MATCHES: 'DIGITMATCH', DIFFERS: 'DIGITDIFF', OVER: 'DIGITOVER', UNDER: 'DIGITUNDER',
  EVEN: 'DIGITEVEN', ODD: 'DIGITODD',
};
const STRATEGY_COLOR: Record<Signal['strategy'], string> = {
  MATCHES: '#00d68f', DIFFERS: '#8b5cf6', OVER: '#00c8ff', UNDER: '#ff4757',
  EVEN: '#f59e0b', ODD: '#ec4899',
};

export default function TradeModal({ signal, onClose }: Props) {
  const instr = getInstrument(signal.symbol);
  const pct = Math.round(signal.confidence * 100);
  const stratColor = STRATEGY_COLOR[signal.strategy];
  const confColor = pct >= 85 ? '#00d68f' : pct >= 75 ? '#ffaa00' : '#4f8ef7';

  const entryLabel =
    signal.strategy === 'MATCHES' ? `Digit ${signal.digit}` :
    signal.strategy === 'DIFFERS' ? `Not ${signal.digit}` :
    signal.strategy === 'OVER'    ? `Over ${signal.barrier}` :
    signal.strategy === 'UNDER'   ? `Under ${(signal.barrier ?? 0) + 1}` :
    signal.strategy === 'EVEN'    ? 'Even digit' :
                                    'Odd digit';

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 100,
        background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(6px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-in"
        style={{
          width: '100%', maxWidth: 440,
          background: 'var(--surface)',
          border: `1px solid ${stratColor}33`,
          borderRadius: 16,
          overflow: 'hidden',
          boxShadow: `0 24px 64px rgba(0,0,0,0.6), 0 0 40px ${stratColor}18`,
        }}
      >
        {/* Top bar */}
        <div style={{ height: 3, background: `linear-gradient(90deg, ${stratColor}, transparent)` }} />

        <div style={{ padding: '20px 24px 24px' }}>
          {/* Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
            <div>
              <span style={{
                fontSize: 11, fontWeight: 700, letterSpacing: '0.08em',
                padding: '2px 8px', borderRadius: 4,
                background: stratColor + '18', color: stratColor,
              }}>{signal.strategy}</span>
              <h2 style={{ fontSize: 20, fontWeight: 800, color: '#fff', marginTop: 6 }}>
                {entryLabel}
              </h2>
              <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
                {instr?.name ?? signal.symbol}
              </p>
            </div>
            <button onClick={onClose} style={{
              background: 'var(--surface-2)', border: '1px solid var(--border)',
              borderRadius: 8, width: 32, height: 32, cursor: 'pointer',
              fontSize: 18, color: 'var(--text-muted)', display: 'flex',
              alignItems: 'center', justifyContent: 'center',
            }}>×</button>
          </div>

          {/* Confidence */}
          <div style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 16px', marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 12 }}>
              <span style={{ color: 'var(--text-muted)' }}>Signal confidence</span>
              <span style={{ color: confColor, fontWeight: 700 }}>{pct}%</span>
            </div>
            <div style={{ height: 6, background: 'var(--surface-3)', borderRadius: 3, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${pct}%`, background: `linear-gradient(90deg, ${confColor}99, ${confColor})`, borderRadius: 3 }} />
            </div>
          </div>

          {/* Contract details */}
          <div style={{ marginBottom: 16 }}>
            <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 10 }}>
              Enter on Deriv manually
            </p>
            {[
              { label: 'Contract type', value: CONTRACT[signal.strategy] },
              { label: 'Symbol', value: instr?.name ?? signal.symbol },
              { label: 'Entry', value: entryLabel },
              { label: 'Duration', value: `${signal.recommendedTicks} tick${signal.recommendedTicks !== 1 ? 's' : ''}` },
              { label: 'Timing', value: signal.suggestedEntry },
            ].map(({ label, value }) => (
              <div key={label} style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: 13,
              }}>
                <span style={{ color: 'var(--text-muted)' }}>{label}</span>
                <span style={{ color: '#fff', fontWeight: 600, fontFamily: label === 'Contract type' ? 'monospace' : 'inherit' }}>{value}</span>
              </div>
            ))}
          </div>

          {/* Reasoning */}
          <div style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 16px', marginBottom: 16 }}>
            <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 10 }}>
              Why this signal
            </p>
            {Object.values(signal.breakdown).map((item) => (
              <div key={item.label} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <span style={{ fontSize: 12, color: 'var(--text-muted)', flex: 1 }}>{item.label}</span>
                <span style={{ fontSize: 11, color: '#fff', opacity: 0.7, fontFamily: 'monospace', width: 60, textAlign: 'right' }}>{item.value}</span>
                <div style={{ width: 60, height: 3, background: 'var(--surface-3)', borderRadius: 2, overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${Math.round(item.score * 100)}%`, background: stratColor, borderRadius: 2 }} />
                </div>
              </div>
            ))}
          </div>

          <button onClick={onClose} style={{
            width: '100%', padding: 12,
            background: 'var(--surface-2)', border: '1px solid var(--border-2)',
            borderRadius: 9, cursor: 'pointer', fontSize: 13,
            color: 'var(--text-muted)', fontWeight: 600,
          }}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
