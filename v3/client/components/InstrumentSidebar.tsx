'use client';

import { useState } from 'react';
import { useScanner } from '@/lib/scannerContext';
import { INSTRUMENTS, INSTRUMENT_GROUPS } from '@/lib/instruments';

const DIGIT_COLORS = [
  '#94a3b8','#60a5fa','#34d399','#2dd4bf',
  '#22d3ee','#facc15','#fb923c','#f87171','#e879f9','#a78bfa',
];

export default function InstrumentSidebar() {
  const { watchedSymbols, watchSymbol, unwatchSymbol, derivConnected, tickCounts, lastDigits, recentDigits } = useScanner();
  const [loading, setLoading] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set(['Crash', 'Boom', 'Jump', 'Step']));

  const toggleGroup = (g: string) => {
    setCollapsed((prev) => {
      const n = new Set(prev);
      n.has(g) ? n.delete(g) : n.add(g);
      return n;
    });
  };

  const toggle = async (id: string) => {
    if (!derivConnected || loading) return;
    setLoading(id);
    try {
      if (watchedSymbols.has(id)) await unwatchSymbol(id);
      else await watchSymbol(id);
    } catch (e) { console.error(e); }
    finally { setLoading(null); }
  };

  return (
    <aside style={{
      width: 220,
      flexShrink: 0,
      borderRight: '1px solid var(--border)',
      background: 'var(--surface)',
      display: 'flex',
      flexDirection: 'column',
      overflowY: 'auto',
    }}>
      <div style={{ padding: '14px 16px 10px', borderBottom: '1px solid var(--border)' }}>
        <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
          Instruments
        </p>
        {!derivConnected && (
          <p style={{ fontSize: 11, color: '#ffaa00', marginTop: 4 }}>Connect Deriv to scan</p>
        )}
      </div>

      <div style={{ flex: 1 }}>
        {INSTRUMENT_GROUPS.map((group) => {
          const instrs = INSTRUMENTS.filter((i) => i.group === group);
          const isCollapsed = collapsed.has(group);

          return (
            <div key={group}>
              <button
                onClick={() => toggleGroup(group)}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '8px 16px', background: 'none', border: 'none', cursor: 'pointer',
                  fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase',
                  color: 'var(--text-dim)', borderTop: '1px solid var(--border)',
                }}
              >
                <span>{group}</span>
                <span style={{ fontSize: 8 }}>{isCollapsed ? '▶' : '▼'}</span>
              </button>

              {!isCollapsed && instrs.map((instr) => {
                const active = watchedSymbols.has(instr.id);
                const isLoading = loading === instr.id;
                const ticks = tickCounts.get(instr.id) ?? 0;
                const lastDig = lastDigits.get(instr.id);
                const recent = recentDigits.get(instr.id) ?? [];

                return (
                  <div
                    key={instr.id}
                    onClick={() => toggle(instr.id)}
                    style={{
                      padding: active ? '10px 16px 12px' : '8px 16px',
                      cursor: derivConnected ? 'pointer' : 'not-allowed',
                      borderBottom: '1px solid var(--border)',
                      background: active ? 'var(--surface-2)' : 'transparent',
                      opacity: !derivConnected ? 0.4 : 1,
                      transition: 'background 0.15s',
                    }}
                  >
                    {/* Row 1: indicator + name + last digit */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                        <span
                          className={active ? 'dot-live' : ''}
                          style={{
                            width: 6, height: 6, borderRadius: '50%', flexShrink: 0,
                            background: active ? 'var(--green)' : 'var(--border-2)',
                            display: 'block',
                          }}
                        />
                        <span style={{ fontSize: 13, fontWeight: 600, color: active ? '#fff' : 'var(--text-muted)' }}>
                          {instr.shortName}
                        </span>
                      </div>

                      {active && lastDig !== undefined && (
                        <span style={{
                          fontSize: 18, fontWeight: 800, fontFamily: 'monospace',
                          color: DIGIT_COLORS[lastDig],
                          lineHeight: 1,
                        }}>
                          {lastDig}
                        </span>
                      )}

                      {isLoading && <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>...</span>}
                    </div>

                    {/* Recent digits stream */}
                    {active && recent.length > 0 && (
                      <div style={{ display: 'flex', gap: 2, marginTop: 7, flexWrap: 'wrap' }}>
                        {recent.slice(-15).map((d, i) => (
                          <span key={i} style={{
                            width: 16, height: 16, borderRadius: 4,
                            background: DIGIT_COLORS[d] + '22',
                            border: `1px solid ${DIGIT_COLORS[d]}44`,
                            color: DIGIT_COLORS[d],
                            fontSize: 9, fontWeight: 700, fontFamily: 'monospace',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                          }}>
                            {d}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Tick count */}
                    {active && ticks > 0 && (
                      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 5 }}>
                        {ticks.toLocaleString()} ticks
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
