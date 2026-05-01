'use client';

import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useScanner } from '@/lib/scannerContext';
import { buildCommands, filterCommands, type Command } from '@/lib/commands';

const GROUP_ORDER: Array<Command['group']> = ['Navigate', 'Tabs', 'Bot', 'Watchlist', 'Trade', 'Other'];

export default function CommandPalette() {
  const router = useRouter();
  const scanner = useScanner();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef  = useRef<HTMLDivElement>(null);

  const close = useCallback(() => { setOpen(false); setQuery(''); setActive(0); }, []);

  // Build commands fresh on each render — captures latest scanner state
  const commands = useMemo(
    () => buildCommands({ router, scanner, closePalette: close }),
    [router, scanner, close],
  );

  const filtered = useMemo(() => filterCommands(commands, query), [commands, query]);

  // Group filtered results in deterministic order
  const grouped = useMemo(() => {
    const out: { group: Command['group']; items: Command[] }[] = [];
    for (const g of GROUP_ORDER) {
      const items = filtered.filter(c => c.group === g);
      if (items.length > 0) out.push({ group: g, items });
    }
    return out;
  }, [filtered]);

  const flatList = useMemo(() => grouped.flatMap(g => g.items), [grouped]);

  // Global Ctrl/Cmd+K toggle, plus Esc to close
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const isMac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);
      const mod = isMac ? e.metaKey : e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(o => !o);
      } else if (e.key === 'Escape' && open) {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  // Focus input when opened; reset selection when query changes
  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 10); }, [open]);
  useEffect(() => { setActive(0); }, [query, open]);

  // Keep active item in view
  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-cmd-idx="${active}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  if (!open) return null;

  const handleKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive(a => Math.min(flatList.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(a => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      flatList[active]?.action();
    }
  };

  return (
    <div
      onClick={close}
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        background: 'rgba(0,0,0,0.55)',
        display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
        paddingTop: '12vh',
        backdropFilter: 'blur(2px)',
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: 'min(640px, 90vw)',
          maxHeight: '70vh',
          background: 'var(--surface)',
          border: '1px solid var(--border-2)',
          borderRadius: 12,
          boxShadow: '0 10px 40px rgba(0,0,0,0.6)',
          display: 'flex', flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Search */}
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
          <input
            ref={inputRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={handleKey}
            placeholder="Type a command or search…"
            style={{
              width: '100%',
              background: 'transparent', border: 'none', outline: 'none',
              color: '#fff', fontSize: 15, fontFamily: 'inherit',
            }}
          />
        </div>

        {/* Results */}
        <div ref={listRef} style={{ overflowY: 'auto', padding: '6px 0' }}>
          {flatList.length === 0 ? (
            <div style={{ padding: 20, textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
              No commands match.
            </div>
          ) : (
            grouped.map(({ group, items }) => (
              <div key={group}>
                <div style={{
                  padding: '8px 16px 4px',
                  fontSize: 9, fontWeight: 700, letterSpacing: '0.1em',
                  color: 'var(--text-muted)', textTransform: 'uppercase',
                }}>
                  {group}
                </div>
                {items.map(cmd => {
                  const idx = flatList.indexOf(cmd);
                  const isActive = idx === active;
                  return (
                    <button
                      key={cmd.id}
                      data-cmd-idx={idx}
                      onMouseEnter={() => setActive(idx)}
                      onClick={() => cmd.action()}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 12,
                        width: '100%', padding: '8px 16px',
                        background: isActive ? 'var(--surface-2)' : 'transparent',
                        border: 'none', borderLeft: `2px solid ${isActive ? 'var(--cyan)' : 'transparent'}`,
                        color: '#fff', fontSize: 13, fontFamily: 'inherit',
                        textAlign: 'left', cursor: 'pointer', transition: 'background 0.1s, border-color 0.1s',
                      }}
                    >
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ fontWeight: 600 }}>{cmd.label}</span>
                        {cmd.hint && (
                          <span style={{ marginLeft: 10, fontSize: 11, color: 'var(--text-muted)' }}>
                            {cmd.hint}
                          </span>
                        )}
                      </span>
                      {isActive && (
                        <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace' }}>↵</span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div style={{
          padding: '8px 16px',
          borderTop: '1px solid var(--border)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          fontSize: 10, color: 'var(--text-muted)',
        }}>
          <span>{flatList.length} command{flatList.length === 1 ? '' : 's'}</span>
          <span style={{ display: 'flex', gap: 14 }}>
            <span><kbd style={kbd}>↑</kbd><kbd style={kbd}>↓</kbd> navigate</span>
            <span><kbd style={kbd}>↵</kbd> run</span>
            <span><kbd style={kbd}>esc</kbd> close</span>
          </span>
        </div>
      </div>
    </div>
  );
}

const kbd: React.CSSProperties = {
  display: 'inline-block',
  padding: '1px 5px',
  margin: '0 2px',
  border: '1px solid var(--border-2)',
  borderRadius: 3,
  background: 'var(--surface-2)',
  color: 'var(--text)',
  fontFamily: 'monospace',
  fontSize: 10,
};
