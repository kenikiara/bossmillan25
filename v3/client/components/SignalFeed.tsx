'use client';

import { useMemo, useState } from 'react';
import { useScanner } from '@/lib/scannerContext';
import SignalCard from './SignalCard';
import type { Signal } from '@/lib/types';
import Link from 'next/link';

const STRATEGIES: Signal['strategy'][] = ['MATCHES', 'DIFFERS', 'OVER', 'UNDER', 'EVEN', 'ODD'];
const STRATEGY_COLOR: Record<Signal['strategy'], string> = {
  MATCHES: '#00d68f', DIFFERS: '#8b5cf6', OVER: '#00c8ff', UNDER: '#ff4757',
  EVEN: '#f59e0b', ODD: '#ec4899',
};

export default function SignalFeed() {
  const { signals, filters, setFilters, watchedSymbols, derivConnected, tickCounts } = useScanner();
  const [sortBy, setSortBy] = useState<'confidence' | 'time'>('confidence');

  const totalTicks = [...tickCounts.values()].reduce((a, b) => a + b, 0);

  const filtered = useMemo(() => {
    const list = [...signals.values()].filter(
      (s) => s.confidence >= filters.minConfidence && filters.strategies.has(s.strategy)
    );
    return sortBy === 'confidence'
      ? list.sort((a, b) => b.confidence - a.confidence)
      : list.sort((a, b) => b.timestamp - a.timestamp);
  }, [signals, filters, sortBy]);

  const toggleStrategy = (s: Signal['strategy']) => {
    const next = new Set(filters.strategies);
    next.has(s) ? next.delete(s) : next.add(s);
    setFilters({ strategies: next });
  };

  /* ── Empty states ── */
  if (!derivConnected) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center', maxWidth: 320 }}>
          <div style={{ fontSize: 40, marginBottom: 16 }}>🔌</div>
          <h3 style={{ fontSize: 18, fontWeight: 700, color: '#fff', marginBottom: 8 }}>Not connected to Deriv</h3>
          <p style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 20 }}>
            Go to Settings and paste your API token to start the scanner.
          </p>
          <Link href="/settings" style={{
            display: 'inline-block', padding: '10px 24px',
            background: 'var(--cyan)', color: '#000',
            borderRadius: 8, fontSize: 14, fontWeight: 700,
            textDecoration: 'none',
          }}>
            Open Settings
          </Link>
        </div>
      </div>
    );
  }

  if (watchedSymbols.size === 0) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center', maxWidth: 320 }}>
          <div style={{ fontSize: 40, marginBottom: 16 }}>📡</div>
          <h3 style={{ fontSize: 18, fontWeight: 700, color: '#fff', marginBottom: 8 }}>Select instruments</h3>
          <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>
            Toggle any instrument in the left sidebar to start scanning for signals.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Toolbar */}
      <div style={{
        display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12,
        padding: '10px 20px', borderBottom: '1px solid var(--border)',
        background: 'var(--surface)', flexShrink: 0,
      }}>
        {/* Stats */}
        <div style={{ display: 'flex', gap: 16, fontSize: 12, color: 'var(--text-muted)', marginRight: 8 }}>
          <span><span style={{ color: '#fff', fontWeight: 600 }}>{watchedSymbols.size}</span> instruments</span>
          <span><span style={{ color: 'var(--green)', fontWeight: 600 }}>{filtered.length}</span> signals</span>
          <span><span style={{ color: 'var(--cyan)', fontWeight: 600 }}>{totalTicks.toLocaleString()}</span> ticks</span>
        </div>

        <div style={{ width: 1, height: 20, background: 'var(--border)' }} />

        {/* Confidence slider */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
          <span style={{ color: 'var(--text-muted)' }}>Min</span>
          <input
            type="range" min={50} max={95} step={5}
            value={Math.round(filters.minConfidence * 100)}
            onChange={(e) => setFilters({ minConfidence: parseInt(e.target.value) / 100 })}
            style={{ width: 80, accentColor: 'var(--cyan)' }}
          />
          <span style={{
            fontFamily: 'monospace', fontWeight: 700, fontSize: 13,
            color: filters.minConfidence >= 0.85 ? 'var(--green)' : filters.minConfidence >= 0.75 ? 'var(--amber)' : 'var(--cyan)',
            minWidth: 34,
          }}>
            {Math.round(filters.minConfidence * 100)}%
          </span>
        </div>

        <div style={{ width: 1, height: 20, background: 'var(--border)' }} />

        {/* Strategy filter */}
        <div style={{ display: 'flex', gap: 4 }}>
          {STRATEGIES.map((s) => {
            const on = filters.strategies.has(s);
            return (
              <button key={s} onClick={() => toggleStrategy(s)} style={{
                padding: '3px 9px', borderRadius: 6, fontSize: 11, fontWeight: 700,
                cursor: 'pointer', border: `1px solid ${on ? STRATEGY_COLOR[s] + '60' : 'var(--border)'}`,
                background: on ? STRATEGY_COLOR[s] + '18' : 'transparent',
                color: on ? STRATEGY_COLOR[s] : 'var(--text-muted)',
                transition: 'all 0.15s',
              }}>
                {s}
              </button>
            );
          })}
        </div>

        {/* Sort */}
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
          {(['confidence', 'time'] as const).map((opt) => (
            <button key={opt} onClick={() => setSortBy(opt)} style={{
              padding: '3px 9px', borderRadius: 6, fontSize: 11, fontWeight: 600,
              cursor: 'pointer',
              background: sortBy === opt ? 'var(--surface-3)' : 'transparent',
              border: `1px solid ${sortBy === opt ? 'var(--border-2)' : 'transparent'}`,
              color: sortBy === opt ? '#fff' : 'var(--text-muted)',
              textTransform: 'capitalize',
            }}>
              {opt}
            </button>
          ))}
        </div>
      </div>

      {/* Cards */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
        {filtered.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', textAlign: 'center' }}>
            <div style={{ fontSize: 36, opacity: 0.3, marginBottom: 12 }}>📊</div>
            <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>
              Scanning for signals ≥ {Math.round(filters.minConfidence * 100)}%…
            </p>
            <p style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 6 }}>
              {totalTicks < 30
                ? `Warming up — need 30 ticks per instrument (${totalTicks} so far)`
                : 'No strong patterns detected yet. Try lowering the confidence threshold.'}
            </p>
          </div>
        ) : (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
            gap: 16,
          }}>
            {filtered.map((sig) => <SignalCard key={sig.id} signal={sig} />)}
          </div>
        )}
      </div>
    </div>
  );
}
