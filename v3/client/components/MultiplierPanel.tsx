'use client';

import { useMemo, useState } from 'react';
import { useScanner } from '@/lib/scannerContext';
import { getInstrument } from '@/lib/instruments';
import { priceToLossAmount, priceToProfitAmount, lossAmountToPrice, profitAmountToPrice } from '@/lib/multiplierMath';
import type { MultiplierSignal } from '@/lib/types';

const DIR_META = {
  MULTUP:   { color: '#00d68f', label: 'MULT UP',   arrow: '▲' },
  MULTDOWN: { color: '#ff4757', label: 'MULT DOWN', arrow: '▼' },
};

export default function MultiplierPanel() {
  const { multiplierSignals, multiplierContracts, account } = useScanner();

  const sortedSignals = useMemo(
    () => [...multiplierSignals.values()].sort((a, b) => b.timestamp - a.timestamp),
    [multiplierSignals],
  );

  const activeContracts = useMemo(
    () => [...multiplierContracts.values()].sort((a, b) => b.openedAt - a.openedAt),
    [multiplierContracts],
  );

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Active multiplier positions */}
      {activeContracts.length > 0 && (
        <Section title={`Active positions (${activeContracts.length})`}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {activeContracts.map(c => (
              <ActiveCard
                key={String(c.contractId)}
                contractId={String(c.contractId)}
                profit={c.profit}
                currentSpot={c.currentSpot}
                bidPrice={c.bidPrice}
                isSold={!!c.isSold}
                openedAt={c.openedAt}
                signal={c.signal}
                stake={c.stake}
                multiplier={c.multiplier}
                direction={c.direction}
                currency={account?.currency || 'USD'}
              />
            ))}
          </div>
        </Section>
      )}

      {/* Live multiplier signals */}
      <Section title={`Live signals${sortedSignals.length > 0 ? ` (${sortedSignals.length})` : ''}`}>
        {sortedSignals.length === 0 ? (
          <Empty
            title="No multiplier signals yet"
            detail="The engine emits a signal when EMA spread, slope alignment, and ATR fit all line up. New 1-minute candles are processed as they close."
          />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 10 }}>
            {sortedSignals.map(sig => (
              <SignalCard key={sig.id} sig={sig} />
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

// ── Signal card ─────────────────────────────────────────────────────────────

function SignalCard({ sig }: { sig: MultiplierSignal }) {
  const { placeMultiplier } = useScanner();
  const [stake, setStake] = useState<number>(1);
  const [placing, setPlacing] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const meta = DIR_META[sig.strategy];
  const inst = getInstrument(sig.symbol);
  const winRate = sig.calibratedWinRate ?? sig.confidence;
  const stale = Date.now() - sig.timestamp > 60_000;

  async function handlePlace() {
    setPlacing(true);
    setResult(null);
    const r = await placeMultiplier({
      symbol: sig.symbol,
      direction: sig.strategy === 'MULTUP' ? 'UP' : 'DOWN',
      stake,
      multiplier: sig.suggestedMultiplier,
      stopLossPrice: sig.stopLossPrice,
      takeProfitPrice: sig.takeProfitPrice,
      signal: sig,
    });
    setPlacing(false);
    setResult(r.ok ? `Placed · ${r.contractId}` : r.error || 'Failed');
    setTimeout(() => setResult(null), 6_000);
  }

  return (
    <div style={{
      background: 'var(--surface)',
      border: `1px solid ${meta.color}33`,
      borderRadius: 12,
      overflow: 'hidden',
      opacity: stale ? 0.55 : 1,
      boxShadow: !stale ? `0 4px 18px ${meta.color}10` : 'none',
    }}>
      <div style={{ height: 2, background: `linear-gradient(90deg, ${meta.color}, transparent)` }} />

      <div style={{ padding: 14 }}>
        {/* Header row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <span style={{
            fontSize: 9, fontWeight: 800, letterSpacing: '0.08em',
            background: meta.color + '20', color: meta.color,
            border: `1px solid ${meta.color}40`, borderRadius: 4, padding: '2px 7px',
          }}>
            {meta.arrow} {meta.label}
          </span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {inst?.shortName || sig.symbol}
          </span>
          <span style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--text-muted)' }}>
            {ago(sig.timestamp)}
          </span>
        </div>

        {/* Confidence + R:R */}
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 8 }}>
          <div>
            <div style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Confidence</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#fff', fontFamily: 'monospace', lineHeight: 1.05 }}>
              {Math.round(winRate * 100)}%
            </div>
          </div>
          <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
            <div style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Reward / risk</div>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#fff', fontFamily: 'monospace', lineHeight: 1.05 }}>
              {sig.expectedPayout.toFixed(2)}×
            </div>
          </div>
        </div>

        {/* Entry / SL / TP */}
        <div style={{
          display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8,
          padding: '8px 10px', background: 'var(--surface-2)', borderRadius: 8, marginBottom: 10,
        }}>
          <Cell label="Entry" value={fmt(sig.entryPrice)} />
          <Cell label="Stop"  value={fmt(sig.stopLossPrice)}   color="#ff4757" />
          <Cell label="Take"  value={fmt(sig.takeProfitPrice)} color="#00d68f" />
        </div>

        {/* Multiplier + ATR */}
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginBottom: 12 }}>
          <span>Multiplier <span style={{ color: '#fff', fontFamily: 'monospace', fontWeight: 700 }}>×{sig.suggestedMultiplier}</span></span>
          <span>ATR <span style={{ color: '#fff', fontFamily: 'monospace', fontWeight: 700 }}>{fmt(sig.atr)}</span></span>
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
              background: placing ? 'var(--surface-3)' : meta.color,
              color: '#000', fontWeight: 800, fontSize: 12,
              border: 'none', borderRadius: 6, cursor: placing || stale ? 'not-allowed' : 'pointer',
              opacity: stale ? 0.5 : 1,
              transition: 'all 0.15s',
            }}
          >
            {placing ? 'Placing…' : `Place $${stake.toFixed(2)}`}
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

// ── Active position card ─────────────────────────────────────────────────────

function ActiveCard({ contractId, profit, currentSpot, bidPrice, isSold, openedAt, signal, stake, multiplier, direction, currency }: {
  contractId: string;
  profit?: number;
  currentSpot?: number;
  bidPrice?: number;
  isSold: boolean;
  openedAt: number;
  signal?: MultiplierSignal;
  stake?: number;
  multiplier?: number;
  direction?: 'UP' | 'DOWN';
  currency: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const profitNum = Number(profit ?? 0);
  const isProfit = profitNum >= 0;
  const meta = signal ? DIR_META[signal.strategy] : { color: '#6b7280', label: 'POSITION', arrow: '·' };
  const canManage = !isSold && !!signal && !!stake && !!multiplier && !!direction;

  return (
    <div style={{
      background: 'var(--surface-2)',
      border: `1px solid ${isProfit ? 'rgba(0,214,143,0.25)' : 'rgba(255,71,87,0.25)'}`,
      borderRadius: 10,
      overflow: 'hidden',
    }}>
      {/* Header row */}
      <div
        onClick={() => canManage && setExpanded(v => !v)}
        style={{
          display: 'grid', gridTemplateColumns: 'auto 1fr auto auto auto', gap: 14, alignItems: 'center',
          padding: '10px 14px',
          cursor: canManage ? 'pointer' : 'default',
        }}
      >
        <span style={{
          fontSize: 9, fontWeight: 800, letterSpacing: '0.08em',
          background: meta.color + '20', color: meta.color,
          border: `1px solid ${meta.color}40`, borderRadius: 4, padding: '2px 6px',
        }}>
          {meta.arrow} {meta.label}
        </span>

        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <span style={{ fontSize: 12, color: '#fff', fontWeight: 600 }}>
            {signal ? (getInstrument(signal.symbol)?.shortName || signal.symbol) : `Contract ${contractId}`}
            {stake != null && multiplier != null && (
              <span style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 400, marginLeft: 8 }}>
                ${stake.toFixed(2)} × {multiplier}
              </span>
            )}
          </span>
          <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
            spot {currentSpot != null ? fmt(currentSpot) : '—'}{bidPrice != null ? ` · bid ${fmt(bidPrice)}` : ''} · {ago(openedAt)}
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
          {isSold ? 'SETTLED' : 'OPEN'}
        </span>

        {canManage && (
          <span style={{
            fontSize: 14, color: 'var(--text-muted)',
            transform: expanded ? 'rotate(180deg)' : 'none',
            transition: 'transform 0.15s',
          }}>▾</span>
        )}
      </div>

      {expanded && canManage && (
        <ManagePanel
          contractId={contractId}
          signal={signal!}
          stake={stake!}
          multiplier={multiplier!}
          direction={direction!}
          currentSpot={currentSpot}
          profit={profitNum}
          currency={currency}
        />
      )}
    </div>
  );
}

// ── Manage panel — trailing-stop / lock-profit controls ─────────────────────

function ManagePanel({ contractId, signal, stake, multiplier, direction, currentSpot, profit, currency }: {
  contractId: string;
  signal: MultiplierSignal;
  stake: number;
  multiplier: number;
  direction: 'UP' | 'DOWN';
  currentSpot?: number;
  profit: number;
  currency: string;
}) {
  const { updateMultiplier } = useScanner();
  const entry = signal.entryPrice;

  // Initial values come from the signal's proposed SL/TP (price levels). The
  // server-side update accepts USD amounts, so the UI converts at submit time.
  const [slPriceInput, setSlPriceInput] = useState<string>(signal.stopLossPrice.toFixed(5).replace(/0+$/, '').replace(/\.$/, ''));
  const [tpPriceInput, setTpPriceInput] = useState<string>(signal.takeProfitPrice.toFixed(5).replace(/0+$/, '').replace(/\.$/, ''));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const slUsd = priceToLossAmount(entry, Number(slPriceInput), stake, multiplier, direction);
  const tpUsd = priceToProfitAmount(entry, Number(tpPriceInput), stake, multiplier, direction);

  async function submit(stopLossUsd?: number, takeProfitUsd?: number, label?: string) {
    setBusy(true);
    setMsg(null);
    const r = await updateMultiplier({ contractId, stopLossUsd, takeProfitUsd });
    setBusy(false);
    setMsg(r.ok ? (label ? `${label} applied.` : 'Updated.') : (r.error || 'Update failed'));
    setTimeout(() => setMsg(null), 5_000);
  }

  // Quick action: move stop-loss to breakeven (entry price).
  // SL price = entry → loss amount = 0 (Deriv treats 0 as "no stop", so we use a
  // tiny epsilon: a 1-cent risk past entry. In practice 0.01 USD = breakeven for
  // any reasonable stake/multiplier.)
  const moveToBreakeven = () => submit(0.01, undefined, 'SL → breakeven');

  // Quick action: lock half of unrealized profit by raising SL to capture 50%.
  // Loss amount that locks +profit/2: stake × multiplier × Δ/entry where Δ is
  // a price level above entry (UP) by an amount producing profit/2 USD.
  const halfProfitMove = profit > 0 ? profit / 2 : null;
  const lockHalfProfit = () => {
    if (halfProfitMove == null) return;
    // To lock half profit, SL must be set such that stop-out yields +halfProfit.
    // Deriv's stop_loss treats a positive number as "max acceptable loss";
    // negative numbers represent guaranteed profit floors. Some brokers use
    // a different convention — we send the negative of half profit (i.e. a
    // floor). If your broker rejects negative stop_loss, fall back to setting
    // it to 0.01 (breakeven) and rely on take_profit at +halfProfit to lock.
    submit(-halfProfitMove, undefined, `Lock +${halfProfitMove.toFixed(2)} ${currency}`);
  };

  return (
    <div style={{
      borderTop: '1px solid var(--border)',
      background: 'var(--surface)',
      padding: '12px 14px',
      display: 'flex', flexDirection: 'column', gap: 10,
    }}>
      <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
        Manage position
      </div>

      {/* Quick actions */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <QuickButton onClick={moveToBreakeven} disabled={busy}>
          Move SL → breakeven
        </QuickButton>
        <QuickButton onClick={lockHalfProfit} disabled={busy || halfProfitMove == null}>
          {halfProfitMove != null
            ? `Lock +${halfProfitMove.toFixed(2)} (½ of profit)`
            : 'Lock ½ profit (need profit > 0)'}
        </QuickButton>
      </div>

      {/* Manual SL/TP price inputs with USD preview */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <ManualField
          label="Stop-loss price"
          value={slPriceInput}
          onChange={setSlPriceInput}
          hint={slUsd != null ? `≈ ${slUsd.toFixed(2)} ${currency} loss` : `Must be ${direction === 'UP' ? 'below' : 'above'} entry ${fmt(entry)}`}
          tone="loss"
        />
        <ManualField
          label="Take-profit price"
          value={tpPriceInput}
          onChange={setTpPriceInput}
          hint={tpUsd != null ? `≈ +${tpUsd.toFixed(2)} ${currency} profit` : `Must be ${direction === 'UP' ? 'above' : 'below'} entry ${fmt(entry)}`}
          tone="profit"
        />
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <button
          onClick={() => submit(slUsd ?? undefined, tpUsd ?? undefined, 'Update')}
          disabled={busy || (slUsd == null && tpUsd == null)}
          style={{
            flex: 1, padding: '8px 14px',
            background: 'var(--cyan)', color: '#000',
            fontWeight: 800, fontSize: 12, border: 'none', borderRadius: 6,
            cursor: busy ? 'not-allowed' : 'pointer', opacity: busy ? 0.5 : 1,
          }}
        >
          {busy ? 'Updating…' : 'Apply changes'}
        </button>
      </div>

      {/* Reference: current spot vs entry, profit so far */}
      <div style={{
        display: 'flex', justifyContent: 'space-between',
        fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace',
        paddingTop: 6, borderTop: '1px solid var(--border)',
      }}>
        <span>entry {fmt(entry)}</span>
        <span>spot {currentSpot != null ? fmt(currentSpot) : '—'}</span>
        <span>{profit >= 0 ? '+' : ''}{profit.toFixed(2)} {currency}</span>
      </div>

      {msg && (
        <div style={{
          fontSize: 11, padding: '6px 10px', borderRadius: 6,
          background: msg.toLowerCase().includes('fail') || msg.toLowerCase().includes('error')
            ? 'rgba(255,71,87,0.1)' : 'rgba(0,214,143,0.1)',
          color: msg.toLowerCase().includes('fail') || msg.toLowerCase().includes('error') ? '#ff4757' : '#00d68f',
        }}>
          {msg}
        </div>
      )}
    </div>
  );
}

function QuickButton({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        padding: '6px 10px',
        background: 'var(--surface-2)',
        border: '1px solid var(--border-2)',
        borderRadius: 6,
        fontSize: 11, fontWeight: 600, color: 'var(--text)',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {children}
    </button>
  );
}

function ManualField({ label, value, onChange, hint, tone }: {
  label: string; value: string; onChange: (v: string) => void;
  hint: string; tone: 'loss' | 'profit';
}) {
  const tint = tone === 'loss' ? '#ff4757' : '#00d68f';
  return (
    <div>
      <label style={{
        fontSize: 9, color: 'var(--text-muted)',
        textTransform: 'uppercase', letterSpacing: '0.08em',
        display: 'block', marginBottom: 4,
      }}>
        {label}
      </label>
      <input
        type="number"
        step="0.00001"
        value={value}
        onChange={e => onChange(e.target.value)}
        style={{
          width: '100%', padding: '7px 9px',
          background: 'var(--surface-3)',
          border: `1px solid ${tint}33`,
          borderRadius: 6, color: '#fff',
          fontSize: 12, fontFamily: 'monospace', outline: 'none',
        }}
      />
      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>{hint}</div>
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
  // Display with up to 5 decimals, trimming trailing zeros
  return v.toFixed(5).replace(/0+$/, '').replace(/\.$/, '');
}
