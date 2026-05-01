'use client';

import { useEffect, useMemo, useState } from 'react';
import { useScanner } from '@/lib/scannerContext';
import { getInstrument } from '@/lib/instruments';
import type { Signal, LHFSignal, MultiplierSignal, AccumulatorSignal } from '@/lib/types';

const SERVER = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3001';

interface RiskBreakdown {
  rawHalfKelly: number;
  drawdownBrake: { multiplier: number; reductionPct: number };
  volatilityBrake: { multiplier: number; ratio: number };
  correlationBrake: { multiplier: number; openPositions: number };
  ceilingByPct: number;
  pctCapApplied: number;
}

interface RiskMetrics {
  expectedValuePerTrade: number;
  expectedValue100Trades: number;
  probabilityOfRuin: number;
  worstStreakLossUSD: number;
  worstStreakHorizon: number;
  worstStreakLossesAt95Pct: number;
  breakEvenWinRate: number;
}

interface RiskContext {
  bankroll: number;
  startingBankroll: number;
  todayPnL: number;
  drawdownPct: number;
  openPositionsCount: number;
}

interface RiskResponse {
  recommendedStake: number;
  tradeable: boolean;
  bindingConstraint: string;
  breakdown?: RiskBreakdown;
  metrics?: RiskMetrics;
  context?: RiskContext;
  notes?: string[];
  reason?: string;
}

const STRATEGY_META: Record<string, { color: string }> = {
  MATCHES:  { color: '#00d68f' },
  DIFFERS:  { color: '#8b5cf6' },
  OVER:     { color: '#00c8ff' },
  UNDER:    { color: '#ff4757' },
  MULTUP:   { color: '#00d68f' },
  MULTDOWN: { color: '#ff4757' },
  ACCU:     { color: '#4f8ef7' },
};

const CONSTRAINT_META: Record<string, { label: string; color: string; tooltip: string }> = {
  kelly:             { label: 'Kelly',        color: '#00d68f', tooltip: 'Sized to half-Kelly fraction. No brakes triggered.' },
  pct_cap:           { label: 'Cap',          color: '#00c8ff', tooltip: 'Stake capped at the per-trade % limit.' },
  drawdown_brake:    { label: 'Drawdown',     color: '#ffaa00', tooltip: 'Reduced because account is in drawdown.' },
  volatility_brake:  { label: 'Volatility',   color: '#ffaa00', tooltip: 'Reduced because regime volatility is abnormal.' },
  correlation_brake: { label: 'Correlation',  color: '#ffaa00', tooltip: 'Reduced because of overlapping open positions.' },
  below_floor:       { label: 'Skip',         color: '#ff4757', tooltip: 'Math says skip — recommended stake is below minimum.' },
};

export default function RiskCalculator() {
  const { signals, lhfSignals, multiplierSignals, accumulatorSignals, derivConnected } = useScanner();
  const [result, setResult] = useState<RiskResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [whatIfStake, setWhatIfStake] = useState<number | null>(null);

  // Pick the highest-quality signal currently visible across ALL products.
  // Leveraged products (multiplier / accumulator) get a small priority bonus
  // because they're rarer and harder-won; digit signals deprioritized slightly.
  const active = useMemo<Signal | LHFSignal | MultiplierSignal | AccumulatorSignal | null>(() => {
    type Candidate = (Signal | LHFSignal | MultiplierSignal | AccumulatorSignal) & { _priority: number };
    const candidates: Candidate[] = [];

    for (const sig of multiplierSignals.values()) {
      candidates.push({ ...sig, _priority: sig.confidence + 0.05 } as Candidate);
    }
    for (const sig of accumulatorSignals.values()) {
      candidates.push({ ...sig, _priority: sig.confidence + 0.05 } as Candidate);
    }
    for (const sig of lhfSignals.values()) {
      candidates.push({ ...sig, _priority: sig.score } as Candidate);
    }
    for (const sig of signals.values()) {
      candidates.push({ ...sig, _priority: sig.confidence - 0.05 } as Candidate);
    }

    candidates.sort((a, b) => b._priority - a._priority);
    return candidates[0] || null;
  }, [signals, lhfSignals, multiplierSignals, accumulatorSignals]);

  useEffect(() => {
    if (!active) { setResult(null); return; }
    let cancelled = false;
    setLoading(true);
    setError(null);

    const score = ('confidence' in active) ? active.confidence : active.score;
    const product: string | undefined = 'product' in active ? active.product : undefined;

    let body: Record<string, unknown>;
    if (product === 'MULTIPLIER') {
      body = {
        signal: {
          symbol: active.symbol,
          strategy: active.strategy,
          confidence: score,
          contractType: active.strategy,
          expectedPayout: (active as MultiplierSignal).expectedPayout,
          product: 'MULTIPLIER',
        },
      };
    } else if (product === 'ACCUMULATOR') {
      body = {
        signal: {
          symbol: active.symbol,
          strategy: active.strategy,
          confidence: score,
          contractType: 'ACCU',
          expectedPayout: (active as AccumulatorSignal).expectedPayout,
          product: 'ACCUMULATOR',
        },
      };
    } else {
      body = {
        signal: {
          symbol: active.symbol,
          strategy: active.strategy,
          confidence: score,
          digit: (active as Signal | LHFSignal).digit,
          barrier: (active as Signal | LHFSignal).barrier,
          contractType: `DIGIT${active.strategy}`,
          expectedPayout: 0.95,
        },
      };
    }

    fetch(`${SERVER}/api/risk-preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
      .then(r => r.json())
      .then(data => {
        if (cancelled) return;
        setResult(data);
        setWhatIfStake(data.recommendedStake ?? null);
      })
      .catch(err => { if (!cancelled) setError(err.message || 'Risk preview failed'); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [active?.id]);

  // Live "what-if" recompute — pure client-side, mirrors server math for EV/ruin
  const whatIf = useMemo(() => {
    if (!result || !result.metrics || whatIfStake == null || !active) return null;
    const winRate = ('confidence' in active) ? active.confidence : active.score;
    let payout = 0.95;
    if ('product' in active) {
      if (active.product === 'MULTIPLIER')  payout = (active as MultiplierSignal).expectedPayout;
      if (active.product === 'ACCUMULATOR') payout = (active as AccumulatorSignal).expectedPayout;
    }
    const ev = (winRate * payout * whatIfStake) - ((1 - winRate) * whatIfStake);
    const lossesP95 = result.metrics.worstStreakLossesAt95Pct;
    const worstLoss = lossesP95 * whatIfStake;
    const stakePctOfBankroll = result.context ? whatIfStake / result.context.bankroll : 0;
    return { ev, ev100: ev * 100, worstLoss, stakePctOfBankroll };
  }, [whatIfStake, result, active]);

  if (!derivConnected) {
    return <Panel><Empty title="Connect to Deriv" detail="Risk calculator activates once your account is connected." /></Panel>;
  }
  if (loading && !result) {
    return <Panel><Empty title="Calculating..." detail="" /></Panel>;
  }
  if (error) {
    return <Panel><Empty title="Risk preview unavailable" detail={error} /></Panel>;
  }
  if (!active || !result) {
    return <Panel><Empty title="Waiting for a signal" detail="The risk calculator analyzes the strongest live signal automatically." /></Panel>;
  }

  const meta = STRATEGY_META[active.strategy] || { color: '#6b7280' };
  const constraint = CONSTRAINT_META[result.bindingConstraint] || { label: result.bindingConstraint, color: '#6b7280', tooltip: '' };
  const inst = getInstrument(active.symbol);
  const score = ('confidence' in active) ? active.confidence : active.score;

  return (
    <Panel>
      {/* Header */}
      <div style={{ padding: '14px 14px 10px', borderBottom: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <span style={{
            fontSize: 9, fontWeight: 800, letterSpacing: '0.08em',
            background: meta.color + '20', color: meta.color,
            border: `1px solid ${meta.color}40`, borderRadius: 4, padding: '2px 7px',
          }}>
            {active.strategy}
          </span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {inst?.shortName || active.symbol}
          </span>
          <span style={{
            marginLeft: 'auto', fontSize: 10, fontWeight: 700,
            background: constraint.color + '15', color: constraint.color,
            border: `1px solid ${constraint.color}30`, borderRadius: 4, padding: '2px 6px',
          }} title={constraint.tooltip}>
            {constraint.label}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Recommended</span>
        </div>
        <div style={{ fontSize: 32, fontWeight: 800, color: '#fff', fontFamily: 'monospace', lineHeight: 1.1, marginTop: 2 }}>
          ${result.recommendedStake.toFixed(2)}
        </div>
        <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
          Signal confidence {Math.round(score * 100)}% · break-even at {Math.round((result.metrics?.breakEvenWinRate ?? 0.513) * 100)}%
        </div>
      </div>

      {/* Sizing waterfall */}
      {result.breakdown && (
        <Section title="Sizing breakdown">
          <Waterfall
            steps={[
              { label: 'Half-Kelly base', value: `$${result.breakdown.rawHalfKelly.toFixed(2)}`, neutral: true },
              ...maybeStep('Drawdown brake', result.breakdown.drawdownBrake.multiplier, result.breakdown.drawdownBrake.reductionPct),
              ...maybeStep('Volatility brake', result.breakdown.volatilityBrake.multiplier),
              ...maybeStep('Correlation brake', result.breakdown.correlationBrake.multiplier),
              { label: `Cap (${(result.breakdown.pctCapApplied * 100).toFixed(0)}% of bankroll)`, value: `$${result.breakdown.ceilingByPct.toFixed(2)}`, neutral: true },
            ]}
          />
        </Section>
      )}

      {/* Forward-looking metrics */}
      {result.metrics && (
        <Section title="Forward-looking">
          <KV label="Expected value / trade"  value={fmtMoney(result.metrics.expectedValuePerTrade)} positive={result.metrics.expectedValuePerTrade >= 0} />
          <KV label="EV over 100 trades"      value={fmtMoney(result.metrics.expectedValue100Trades)} positive={result.metrics.expectedValue100Trades >= 0} />
          <KV label="Probability of ruin"     value={`${(result.metrics.probabilityOfRuin * 100).toFixed(2)}%`} warning={result.metrics.probabilityOfRuin > 0.2} />
          <KV label={`Worst-case loss (next ${result.metrics.worstStreakHorizon})`} value={`-$${result.metrics.worstStreakLossUSD.toFixed(2)}`} warning />
        </Section>
      )}

      {/* What-if slider */}
      {result.tradeable && result.context && (
        <Section title="What-if stake">
          <input
            type="range"
            min={0.35}
            max={Math.max(result.context.bankroll * 0.15, 1)}
            step={0.01}
            value={whatIfStake ?? result.recommendedStake}
            onChange={e => setWhatIfStake(Number(e.target.value))}
            style={{ width: '100%', accentColor: 'var(--cyan)', marginBottom: 8 }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginBottom: 8 }}>
            <span>Stake: <span style={{ color: '#fff', fontFamily: 'monospace', fontWeight: 700 }}>${(whatIfStake ?? 0).toFixed(2)}</span></span>
            <span>{((whatIf?.stakePctOfBankroll ?? 0) * 100).toFixed(2)}% of bankroll</span>
          </div>
          {whatIf && (
            <>
              <KV label="EV / trade"      value={fmtMoney(whatIf.ev)}      positive={whatIf.ev >= 0} small />
              <KV label="EV / 100 trades" value={fmtMoney(whatIf.ev100)}   positive={whatIf.ev100 >= 0} small />
              <KV label="Worst-case loss" value={`-$${whatIf.worstLoss.toFixed(2)}`} warning small />
            </>
          )}
        </Section>
      )}

      {/* Account context */}
      {result.context && (
        <Section title="Account">
          <KV label="Bankroll"          value={`$${result.context.bankroll.toFixed(2)}`} />
          <KV label="Today's P&L"       value={fmtMoney(result.context.todayPnL)} positive={result.context.todayPnL >= 0} />
          <KV label="Drawdown"          value={`${(result.context.drawdownPct * 100).toFixed(2)}%`} warning={result.context.drawdownPct > 0.05} />
          <KV label="Open positions"    value={String(result.context.openPositionsCount)} />
        </Section>
      )}

      {/* Notes / reasoning */}
      {(result.notes?.length || result.reason) && (
        <Section title="Why this number">
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            {result.reason && <li style={{ marginBottom: 6 }}>• {result.reason}</li>}
            {result.notes?.map((n, i) => <li key={i} style={{ marginBottom: 6 }}>• {n}</li>)}
          </ul>
        </Section>
      )}
    </Panel>
  );
}

// ── Building blocks ──────────────────────────────────────────────────────────

function Panel({ children }: { children: React.ReactNode }) {
  return (
    <aside style={{
      width: 300, flexShrink: 0,
      background: 'var(--surface)',
      borderLeft: '1px solid var(--border)',
      overflowY: 'auto',
      display: 'flex', flexDirection: 'column',
    }}>
      <div style={{
        padding: '10px 14px', borderBottom: '1px solid var(--border)',
        fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--text-muted)',
        textTransform: 'uppercase',
      }}>
        Risk Calculator
      </div>
      {children}
    </aside>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--border)' }}>
      <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 8 }}>
        {title}
      </div>
      {children}
    </div>
  );
}

function KV({ label, value, positive, warning, small }: {
  label: string; value: string;
  positive?: boolean; warning?: boolean; small?: boolean;
}) {
  let color = '#fff';
  if (positive === true)  color = '#00d68f';
  if (positive === false) color = '#ff4757';
  if (warning)            color = '#ffaa00';
  return (
    <div style={{
      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
      fontSize: small ? 11 : 12, marginBottom: 5,
    }}>
      <span style={{ color: 'var(--text-muted)' }}>{label}</span>
      <span style={{ color, fontFamily: 'monospace', fontWeight: 700 }}>{value}</span>
    </div>
  );
}

function Waterfall({ steps }: { steps: Array<{ label: string; value: string; neutral?: boolean; reduction?: number }> }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {steps.map((s, i) => (
        <div key={i} style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          fontSize: 11, color: s.neutral ? 'var(--text)' : '#ffaa00',
        }}>
          <span style={{ color: s.neutral ? 'var(--text-muted)' : '#ffaa00aa' }}>{s.label}</span>
          <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{s.value}</span>
        </div>
      ))}
    </div>
  );
}

function Empty({ title, detail }: { title: string; detail: string }) {
  return (
    <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: '#fff', marginBottom: 6 }}>{title}</div>
      {detail && <div style={{ fontSize: 11, lineHeight: 1.5 }}>{detail}</div>}
    </div>
  );
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function maybeStep(label: string, multiplier: number, reductionPct?: number) {
  if (multiplier >= 0.99) return [];
  const reduction = reductionPct ?? (1 - multiplier);
  return [{
    label: `× ${label}`,
    value: `−${(reduction * 100).toFixed(0)}%`,
    neutral: false,
    reduction,
  }];
}

function fmtMoney(v: number): string {
  const sign = v >= 0 ? '+' : '−';
  return `${sign}$${Math.abs(v).toFixed(2)}`;
}
