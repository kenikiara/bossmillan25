'use client';

import { useMemo, useState } from 'react';
import { useScanner } from '@/lib/scannerContext';
import { getInstrument } from '@/lib/instruments';
import type { AccumulatorSignal } from '@/lib/types';

const ACCU_COLOR = '#4f8ef7';

export default function AccumulatorPanel() {
  const { accumulatorSignals, accumulatorContracts, account } = useScanner();

  const sortedSignals = useMemo(
    () => [...accumulatorSignals.values()].sort((a, b) => b.timestamp - a.timestamp),
    [accumulatorSignals],
  );

  const activeContracts = useMemo(
    () => [...accumulatorContracts.values()].sort((a, b) => b.openedAt - a.openedAt),
    [accumulatorContracts],
  );

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Active accumulator positions */}
      {activeContracts.length > 0 && (
        <Section title={`Active positions (${activeContracts.length})`}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {activeContracts.map(c => (
              <ActiveCard
                key={String(c.contractId)}
                contractId={String(c.contractId)}
                profit={c.profit}
                currentSpot={c.currentSpot}
                highBarrier={c.highBarrier}
                lowBarrier={c.lowBarrier}
                tickCount={c.tickCount}
                isSold={!!c.isSold}
                openedAt={c.openedAt}
                signal={c.signal}
                currency={account?.currency || 'USD'}
              />
            ))}
          </div>
        </Section>
      )}

      {/* Live accumulator signals */}
      <Section title={`Live signals${sortedSignals.length > 0 ? ` (${sortedSignals.length})` : ''}`}>
        {sortedSignals.length === 0 ? (
          <Empty
            title="No accumulator signals yet"
            detail="Accumulators win when price stays inside a tight dynamic barrier. The engine fires when ATR drops below baseline, recent range is compressed, and price is centered (not breaking out). It's the opposite regime from multipliers."
          />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 10 }}>
            {sortedSignals.map(sig => <SignalCard key={sig.id} sig={sig} />)}
          </div>
        )}
      </Section>
    </div>
  );
}

// ── Signal card ─────────────────────────────────────────────────────────────

function SignalCard({ sig }: { sig: AccumulatorSignal }) {
  const { placeAccumulator } = useScanner();
  const [stake, setStake] = useState<number>(1);
  const [placing, setPlacing] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const inst = getInstrument(sig.symbol);
  const winRate = sig.calibratedWinRate ?? sig.confidence;
  const stale = Date.now() - sig.timestamp > 90_000;
  const tpUsd = +(stake * sig.takeProfitFraction).toFixed(2);

  async function handlePlace() {
    setPlacing(true);
    setResult(null);
    const r = await placeAccumulator({
      symbol: sig.symbol,
      stake,
      growthRate: sig.suggestedGrowthRate,
      takeProfit: tpUsd,
      signal: sig,
    });
    setPlacing(false);
    setResult(r.ok ? `Placed · ${r.contractId}` : r.error || 'Failed');
    setTimeout(() => setResult(null), 6_000);
  }

  return (
    <div style={{
      background: 'var(--surface)',
      border: `1px solid ${ACCU_COLOR}33`,
      borderRadius: 12,
      overflow: 'hidden',
      opacity: stale ? 0.55 : 1,
      boxShadow: !stale ? `0 4px 18px ${ACCU_COLOR}10` : 'none',
    }}>
      <div style={{ height: 2, background: `linear-gradient(90deg, ${ACCU_COLOR}, transparent)` }} />

      <div style={{ padding: 14 }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <span style={{
            fontSize: 9, fontWeight: 800, letterSpacing: '0.08em',
            background: ACCU_COLOR + '20', color: ACCU_COLOR,
            border: `1px solid ${ACCU_COLOR}40`, borderRadius: 4, padding: '2px 7px',
          }}>
            🌱 ACCU
          </span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {inst?.shortName || sig.symbol}
          </span>
          <span style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--text-muted)' }}>
            {ago(sig.timestamp)}
          </span>
        </div>

        {/* Confidence + Growth rate */}
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 8 }}>
          <div>
            <div style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Confidence</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#fff', fontFamily: 'monospace', lineHeight: 1.05 }}>
              {Math.round(winRate * 100)}%
            </div>
          </div>
          <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
            <div style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Growth rate</div>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#fff', fontFamily: 'monospace', lineHeight: 1.05 }}>
              {(sig.suggestedGrowthRate * 100).toFixed(1)}%/tick
            </div>
          </div>
        </div>

        {/* Entry / TP / Ticks */}
        <div style={{
          display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8,
          padding: '8px 10px', background: 'var(--surface-2)', borderRadius: 8, marginBottom: 10,
        }}>
          <Cell label="Entry"  value={fmt(sig.entryPrice)} />
          <Cell label="TP"     value={`+${(sig.takeProfitFraction * 100).toFixed(0)}%`} color="#00d68f" />
          <Cell label="~Ticks" value={`~${sig.ticksToTarget}`} />
        </div>

        {/* ATR + ratio */}
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginBottom: 12 }}>
          <span>ATR <span style={{ color: '#fff', fontFamily: 'monospace', fontWeight: 700 }}>{fmt(sig.atr)}</span></span>
          <span>vs baseline <span style={{ color: sig.atrRatio < 0.7 ? '#00d68f' : '#fff', fontFamily: 'monospace', fontWeight: 700 }}>{(sig.atrRatio * 100).toFixed(0)}%</span></span>
        </div>

        {/* Stake + place */}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div style={{ flex: 1 }}>
            <input
              type="number"
              min={0.35}
              step={0.5}
              value={stake}
              onChange={e => setStake(Number(e.target.value))}
              disabled={placing || stale}
              style={{
                width: '100%', padding: '8px 10px',
                background: 'var(--surface-3)', border: '1px solid var(--border)',
                borderRadius: 6, color: '#fff', fontSize: 13, fontFamily: 'monospace', outline: 'none',
              }}
            />
          </div>
          <button
            onClick={handlePlace}
            disabled={placing || stale || stake < 0.35}
            style={{
              padding: '8px 14px',
              background: placing ? 'var(--surface-3)' : ACCU_COLOR,
              color: '#000', fontWeight: 800, fontSize: 12,
              border: 'none', borderRadius: 6, cursor: placing || stale ? 'not-allowed' : 'pointer',
              opacity: stale ? 0.5 : 1,
              transition: 'all 0.15s',
            }}
          >
            {placing ? 'Placing…' : `Place $${stake.toFixed(2)} → +$${tpUsd.toFixed(2)}`}
          </button>
        </div>

        {result && (
          <div style={{
            marginTop: 8, fontSize: 11, padding: '6px 10px', borderRadius: 6,
            background: result.startsWith('Placed') ? 'rgba(0,214,143,0.1)' : 'rgba(255,71,87,0.1)',
            color: result.startsWith('Placed') ? '#00d68f' : '#ff4757',
          }}>
            {result}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Active accumulator card ─────────────────────────────────────────────────

function ActiveCard({ contractId, profit, currentSpot, highBarrier, lowBarrier, tickCount, isSold, openedAt, signal, currency }: {
  contractId: string;
  profit?: number;
  currentSpot?: number;
  highBarrier?: number;
  lowBarrier?: number;
  tickCount?: number;
  isSold: boolean;
  openedAt: number;
  signal?: import('@/lib/types').AccumulatorSignal;
  currency: string;
}) {
  const profitNum = Number(profit ?? 0);
  const isProfit = profitNum >= 0;

  // Position-in-band visualization: where is currentSpot inside [low, high]?
  let positionPct: number | null = null;
  if (currentSpot != null && highBarrier != null && lowBarrier != null && highBarrier > lowBarrier) {
    positionPct = Math.max(0, Math.min(1, (currentSpot - lowBarrier) / (highBarrier - lowBarrier)));
  }
  const distToBarrier = currentSpot != null && highBarrier != null && lowBarrier != null
    ? Math.min(highBarrier - currentSpot, currentSpot - lowBarrier)
    : null;

  return (
    <div style={{
      padding: '10px 14px',
      background: 'var(--surface-2)',
      border: `1px solid ${isProfit ? 'rgba(0,214,143,0.25)' : 'rgba(255,71,87,0.25)'}`,
      borderRadius: 10,
      display: 'flex', flexDirection: 'column', gap: 8,
    }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr auto auto', gap: 14, alignItems: 'center' }}>
        <span style={{
          fontSize: 9, fontWeight: 800, letterSpacing: '0.08em',
          background: ACCU_COLOR + '20', color: ACCU_COLOR,
          border: `1px solid ${ACCU_COLOR}40`, borderRadius: 4, padding: '2px 6px',
        }}>
          🌱 ACCU
        </span>

        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <span style={{ fontSize: 12, color: '#fff', fontWeight: 600 }}>
            {signal ? (getInstrument(signal.symbol)?.shortName || signal.symbol) : `Contract ${contractId}`}
          </span>
          <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
            spot {currentSpot != null ? fmt(currentSpot) : '—'}{tickCount != null ? ` · ${tickCount} ticks` : ''} · {ago(openedAt)}
          </span>
        </div>

        <div style={{
          fontSize: 16, fontWeight: 800, fontFamily: 'monospace',
          color: isProfit ? '#00d68f' : '#ff4757',
        }}>
          {isProfit ? '+' : ''}{profitNum.toFixed(2)} <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{currency}</span>
        </div>

        <span style={{
          fontSize: 9, fontWeight: 700, letterSpacing: '0.08em',
          color: isSold ? 'var(--text-muted)' : '#00d68f',
          background: isSold ? 'var(--surface-3)' : 'rgba(0,214,143,0.1)',
          border: `1px solid ${isSold ? 'var(--border)' : 'rgba(0,214,143,0.3)'}`,
          borderRadius: 4, padding: '2px 7px',
        }}>
          {isSold ? 'KNOCKED OUT' : 'IN BAND'}
        </span>
      </div>

      {/* Barrier band visualization */}
      {positionPct != null && (
        <div>
          <div style={{
            position: 'relative', height: 6, background: 'var(--surface-3)', borderRadius: 3,
            border: '1px solid var(--border)',
          }}>
            <div style={{
              position: 'absolute', left: `${positionPct * 100}%`, top: -2, bottom: -2,
              width: 2, background: ACCU_COLOR, transform: 'translateX(-50%)',
              boxShadow: `0 0 6px ${ACCU_COLOR}`,
            }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, color: 'var(--text-muted)', marginTop: 4, fontFamily: 'monospace' }}>
            <span>low {lowBarrier != null ? fmt(lowBarrier) : '—'}</span>
            {distToBarrier != null && <span>nearest barrier {distToBarrier.toFixed(5)}</span>}
            <span>{highBarrier != null ? fmt(highBarrier) : '—'} high</span>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Building blocks ─────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{
        fontSize: 9, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--text-muted)',
        textTransform: 'uppercase', marginBottom: 10,
      }}>
        {title}
      </div>
      {children}
    </div>
  );
}

function Cell({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      <span style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{label}</span>
      <span style={{ fontSize: 12, fontFamily: 'monospace', fontWeight: 700, color: color || '#fff' }}>{value}</span>
    </div>
  );
}

function Empty({ title, detail }: { title: string; detail: string }) {
  return (
    <div style={{
      padding: 28, textAlign: 'center',
      background: 'var(--surface)', border: '1px dashed var(--border-2)', borderRadius: 10,
    }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: '#fff', marginBottom: 6 }}>{title}</div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5, maxWidth: 480, margin: '0 auto' }}>{detail}</div>
    </div>
  );
}

function ago(timestamp: number): string {
  const s = Math.floor((Date.now() - timestamp) / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return `${h}h ago`;
}

function fmt(v: number | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return v.toFixed(5).replace(/0+$/, '').replace(/\.$/, '');
}
