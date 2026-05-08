'use client';

import { useState } from 'react';
import type { Signal } from '@/lib/types';
import { getInstrument } from '@/lib/instruments';
import TradeModal from './TradeModal';

const DIGIT_COLORS = [
  '#94a3b8','#60a5fa','#34d399','#2dd4bf',
  '#22d3ee','#facc15','#fb923c','#f87171','#e879f9','#a78bfa',
];

function getConf(pct: number) {
  if (pct >= 85) return { color: '#00d68f', glow: 'rgba(0,214,143,0.15)', label: 'Strong' };
  if (pct >= 75) return { color: '#ffaa00', glow: 'rgba(255,170,0,0.12)', label: 'Good' };
  return       { color: '#4f8ef7', glow: 'rgba(79,142,247,0.12)', label: 'Moderate' };
}

const STRATEGY_COLOR: Record<Signal['strategy'], string> = {
  MATCHES: '#00d68f',
  DIFFERS: '#8b5cf6',
  OVER:    '#00c8ff',
  UNDER:   '#ff4757',
  EVEN:    '#f59e0b',
  ODD:     '#ec4899',
};

export default function SignalCard({ signal }: { signal: Signal }) {
  const [showModal, setShowModal] = useState(false);
  const instr = getInstrument(signal.symbol);
  const pct = Math.round(signal.confidence * 100);
  const conf = getConf(pct);
  const stratColor = STRATEGY_COLOR[signal.strategy];

  const digitColor = signal.digit !== undefined ? DIGIT_COLORS[signal.digit] : conf.color;

  const entryLabel =
    signal.strategy === 'MATCHES' ? `Digit ${signal.digit}` :
    signal.strategy === 'DIFFERS' ? `Not ${signal.digit}` :
    signal.strategy === 'OVER'    ? `Over ${signal.barrier}` :
    signal.strategy === 'UNDER'   ? `Under ${(signal.barrier ?? 0) + 1}` :
    signal.strategy === 'EVEN'    ? 'Even digit' :
                                    'Odd digit';

  const age = Math.round((Date.now() - signal.timestamp) / 1000);
  const stale = age > 30;
  // calibratedWinRate is optionally injected by the server once calibration data exists
  const calibrated = (signal as Signal & { calibratedWinRate?: number }).calibratedWinRate;

  return (
    <>
      <div
        className="animate-in"
        style={{
          background: 'var(--surface)',
          border: `1px solid ${conf.color}33`,
          borderRadius: 14,
          overflow: 'hidden',
          opacity: stale ? 0.55 : 1,
          boxShadow: `0 4px 24px ${conf.glow}`,
          transition: 'opacity 0.3s',
        }}
      >
        {/* Top accent bar */}
        <div style={{ height: 3, background: `linear-gradient(90deg, ${stratColor}, transparent)` }} />

        <div style={{ padding: '16px 18px 18px' }}>
          {/* Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                <span style={{
                  fontSize: 10, fontWeight: 700, letterSpacing: '0.08em',
                  padding: '2px 7px', borderRadius: 4,
                  background: stratColor + '18', color: stratColor, border: `1px solid ${stratColor}33`,
                }}>
                  {signal.strategy}
                </span>
                <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                  {stale ? `${age}s ago` : 'live'}
                </span>
              </div>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 1 }}>
                {instr?.name ?? signal.symbol}
              </p>
            </div>

            {/* Confidence / calibrated win rate */}
            <div style={{ textAlign: 'right' }}>
              <div style={{
                fontSize: 28, fontWeight: 800, fontFamily: 'monospace',
                color: conf.color, lineHeight: 1,
              }}>
                {calibrated !== undefined
                  ? `${Math.round(calibrated * 100)}%`
                  : `${pct}%`}
              </div>
              <div style={{ fontSize: 10, color: conf.color, opacity: 0.7, marginTop: 1 }}>
                {calibrated !== undefined ? 'Calibrated' : conf.label}
              </div>
              {calibrated === undefined && (
                <div style={{ fontSize: 9, color: 'var(--text-muted)', opacity: 0.5, marginTop: 1 }}>
                  raw · uncalibrated
                </div>
              )}
            </div>
          </div>

          {/* Entry digit — big focal point */}
          <div style={{
            background: 'var(--surface-2)',
            border: '1px solid var(--border)',
            borderRadius: 10,
            padding: '12px 16px',
            marginBottom: 12,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}>
            <div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 3 }}>Entry</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: digitColor, fontFamily: 'monospace' }}>
                {entryLabel}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 3 }}>Duration</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>
                {signal.recommendedTicks} tick{signal.recommendedTicks !== 1 ? 's' : ''}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 3 }}>Timing</div>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--cyan)' }}>
                {signal.suggestedEntry}
              </div>
            </div>
          </div>

          {/* Confidence bar */}
          <div style={{ marginBottom: 12 }}>
            <div style={{
              height: 6, background: 'var(--surface-3)',
              borderRadius: 3, overflow: 'hidden',
            }}>
              <div className="conf-bar" style={{
                height: '100%', width: `${pct}%`,
                background: `linear-gradient(90deg, ${conf.color}99, ${conf.color})`,
                borderRadius: 3,
              }} />
            </div>
          </div>

          {/* Breakdown */}
          <div style={{ marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {Object.values(signal.breakdown).map((item) => (
              <div key={item.label} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 11, color: 'var(--text-muted)', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {item.label}
                </span>
                <span style={{ fontSize: 11, color: '#fff', opacity: 0.6, width: 52, textAlign: 'right', flexShrink: 0, fontFamily: 'monospace' }}>
                  {item.value}
                </span>
                <div style={{ width: 50, height: 3, background: 'var(--surface-3)', borderRadius: 2, flexShrink: 0, overflow: 'hidden' }}>
                  <div style={{
                    height: '100%', width: `${Math.round(item.score * 100)}%`,
                    background: conf.color, borderRadius: 2,
                    transition: 'width 0.5s ease',
                  }} />
                </div>
              </div>
            ))}
          </div>

          {/* Outcome */}
          {signal.outcome && (
            <div style={{
              display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12,
              background: signal.outcome.won ? 'rgba(0,214,143,0.1)' : 'rgba(255,71,87,0.1)',
              border: `1px solid ${signal.outcome.won ? 'rgba(0,214,143,0.3)' : 'rgba(255,71,87,0.3)'}`,
              borderRadius: 8, padding: '8px 12px',
            }}>
              <span style={{ fontSize: 18 }}>{signal.outcome.won ? '✅' : '❌'}</span>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: signal.outcome.won ? '#00d68f' : '#ff4757' }}>
                  {signal.outcome.won ? 'Correct!' : 'Missed'}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  Actual digit: <strong style={{ color: '#fff' }}>{signal.outcome.actualDigit}</strong>
                </div>
              </div>
            </div>
          )}

          {/* CTA */}
          {!signal.outcome && (
          <button
            onClick={() => setShowModal(true)}
            style={{
              width: '100%', padding: '10px',
              background: conf.color + '15',
              border: `1px solid ${conf.color}40`,
              borderRadius: 9, cursor: 'pointer',
              fontSize: 13, fontWeight: 700,
              color: conf.color,
              transition: 'all 0.15s',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = conf.color + '28'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = conf.color + '15'; }}
          >
            Take Trade →
          </button>
          )}
        </div>
      </div>

      {showModal && <TradeModal signal={signal} onClose={() => setShowModal(false)} />}
    </>
  );
}
