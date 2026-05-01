'use client';

import { useEffect, useMemo, useState } from 'react';

const SERVER = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3001';

interface CalibrationBin {
  strategy: string;
  symbol: string;
  rawLow: number;
  rawHigh: number;
  midConfidence: number;
  trueWinRate: number;
  count: number;
}

interface CalibrationResponse {
  loaded: boolean;
  binCount: number;
  bins: CalibrationBin[];
}

const STRATEGY_COLOR: Record<string, string> = {
  MATCHES:  '#00d68f',
  DIFFERS:  '#8b5cf6',
  OVER:     '#00c8ff',
  UNDER:    '#ff4757',
  MULTUP:   '#00d68f',
  MULTDOWN: '#ff4757',
};

export default function CalibrationChart() {
  const [data, setData] = useState<CalibrationResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hovered, setHovered] = useState<CalibrationBin | null>(null);
  const [strategyFilter, setStrategyFilter] = useState<string>('ALL');

  useEffect(() => {
    fetch(`${SERVER}/api/calibration`)
      .then(r => r.json())
      .then(setData)
      .catch(err => setError(err.message || 'Failed to load calibration'));
  }, []);

  const strategies = useMemo(() => {
    if (!data?.bins) return [];
    return Array.from(new Set(data.bins.map(b => b.strategy))).sort();
  }, [data]);

  const visibleBins = useMemo(() => {
    if (!data?.bins) return [];
    return strategyFilter === 'ALL'
      ? data.bins
      : data.bins.filter(b => b.strategy === strategyFilter);
  }, [data, strategyFilter]);

  // Aggregate stats across visible bins (weighted by count)
  const stats = useMemo(() => {
    if (visibleBins.length === 0) return null;
    let totalCount = 0, sumPredicted = 0, sumActual = 0, sumDelta = 0, weightedDelta = 0;
    for (const b of visibleBins) {
      const c = Math.max(1, b.count);
      totalCount += c;
      sumPredicted += b.midConfidence * c;
      sumActual    += b.trueWinRate    * c;
      sumDelta     += Math.abs(b.midConfidence - b.trueWinRate);
      weightedDelta += Math.abs(b.midConfidence - b.trueWinRate) * c;
    }
    return {
      totalCount,
      avgPredicted: sumPredicted / totalCount,
      avgActual:    sumActual    / totalCount,
      meanAbsError: weightedDelta / totalCount, // weighted MAE (calibration error)
      binsShown: visibleBins.length,
    };
  }, [visibleBins]);

  if (error) return <Empty title="Couldn't load calibration data" detail={error} />;
  if (!data) return <Empty title="Loading calibration…" detail="" />;
  if (!data.loaded) {
    return (
      <Empty
        title="No calibration data yet"
        detail="Run the backtester (npm run backtest -- <symbol> <fromMonth> <toMonth>) to populate this chart. It compares the model's predicted win rate against actual out-of-sample win rate per confidence bin."
      />
    );
  }

  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#fff' }}>Calibration: predicted vs actual</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
            Each dot is a confidence bucket from backtests. Closer to the diagonal = better calibrated. Bigger = more samples.
          </div>
        </div>
        <select
          value={strategyFilter}
          onChange={e => setStrategyFilter(e.target.value)}
          style={{
            background: 'var(--surface-2)', border: '1px solid var(--border)',
            borderRadius: 6, color: '#fff', fontSize: 11, padding: '4px 8px', outline: 'none',
          }}
        >
          <option value="ALL">All strategies</option>
          {strategies.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <Chart bins={visibleBins} hovered={hovered} setHovered={setHovered} />

      {/* Stats row */}
      {stats && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginTop: 14 }}>
          <Stat label="Bins"            value={String(stats.binsShown)} />
          <Stat label="Total samples"   value={stats.totalCount.toLocaleString()} />
          <Stat label="Mean abs error"  value={`${(stats.meanAbsError * 100).toFixed(1)}pp`}
                tone={stats.meanAbsError < 0.05 ? 'good' : stats.meanAbsError < 0.10 ? 'warn' : 'bad'} />
          <Stat label="Predicted vs actual" value={`${(stats.avgPredicted * 100).toFixed(1)}% / ${(stats.avgActual * 100).toFixed(1)}%`} />
        </div>
      )}

      {/* Hover detail */}
      {hovered && (
        <div style={{
          marginTop: 12, padding: '10px 12px',
          background: 'var(--surface-2)', borderRadius: 8,
          fontSize: 11, color: 'var(--text-muted)',
          display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12,
        }}>
          <div><span style={{ color: STRATEGY_COLOR[hovered.strategy] || '#fff', fontWeight: 700 }}>{hovered.strategy}</span> · {hovered.symbol}</div>
          <div>Bucket <span style={{ color: '#fff', fontFamily: 'monospace' }}>{(hovered.rawLow * 100).toFixed(0)}–{(hovered.rawHigh * 100).toFixed(0)}%</span></div>
          <div>Predicted <span style={{ color: '#fff', fontFamily: 'monospace' }}>{(hovered.midConfidence * 100).toFixed(1)}%</span></div>
          <div>Actual <span style={{ color: '#fff', fontFamily: 'monospace' }}>{(hovered.trueWinRate * 100).toFixed(1)}%</span> · n={hovered.count}</div>
        </div>
      )}

      {/* Legend */}
      <div style={{ display: 'flex', gap: 14, marginTop: 12, flexWrap: 'wrap', fontSize: 10, color: 'var(--text-muted)' }}>
        {strategies.map(s => (
          <span key={s} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{
              width: 8, height: 8, borderRadius: '50%',
              background: STRATEGY_COLOR[s] || '#888',
            }} />
            {s}
          </span>
        ))}
      </div>
    </div>
  );
}

// ── Chart SVG ────────────────────────────────────────────────────────────────

function Chart({ bins, hovered, setHovered }: {
  bins: CalibrationBin[];
  hovered: CalibrationBin | null;
  setHovered: (b: CalibrationBin | null) => void;
}) {
  const W = 560, H = 360, PAD = 38;
  const px = (frac: number) => PAD + frac * (W - PAD * 2);
  const py = (frac: number) => H - PAD - frac * (H - PAD * 2);

  // Domain: 0.4 to 1.0 (most calibration buckets fall here for trading signals)
  const domainLo = 0.4;
  const domainHi = 1.0;
  const scaleX = (v: number) => px((v - domainLo) / (domainHi - domainLo));
  const scaleY = (v: number) => py((v - domainLo) / (domainHi - domainLo));

  const maxCount = Math.max(1, ...bins.map(b => b.count));

  // Gridlines / labels at 50, 60, 70, 80, 90, 100
  const ticks = [0.5, 0.6, 0.7, 0.8, 0.9, 1.0];

  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ display: 'block', background: 'var(--surface-2)', borderRadius: 8 }}>
      {/* Grid */}
      {ticks.map(t => (
        <g key={`xt${t}`}>
          <line x1={scaleX(t)} y1={PAD} x2={scaleX(t)} y2={H - PAD}
                stroke="var(--border)" strokeWidth={0.5} strokeDasharray="2,4" />
          <text x={scaleX(t)} y={H - PAD + 14} fontSize={9} fill="var(--text-muted)" textAnchor="middle">
            {Math.round(t * 100)}%
          </text>
        </g>
      ))}
      {ticks.map(t => (
        <g key={`yt${t}`}>
          <line x1={PAD} y1={scaleY(t)} x2={W - PAD} y2={scaleY(t)}
                stroke="var(--border)" strokeWidth={0.5} strokeDasharray="2,4" />
          <text x={PAD - 6} y={scaleY(t) + 3} fontSize={9} fill="var(--text-muted)" textAnchor="end">
            {Math.round(t * 100)}%
          </text>
        </g>
      ))}

      {/* Diagonal — perfect calibration line */}
      <line
        x1={scaleX(domainLo)} y1={scaleY(domainLo)}
        x2={scaleX(domainHi)} y2={scaleY(domainHi)}
        stroke="#ffffff" strokeWidth={1} strokeDasharray="4,4" opacity={0.35}
      />
      <text x={scaleX(0.95)} y={scaleY(0.95) - 8} fontSize={9} fill="var(--text-muted)" textAnchor="end">
        perfect calibration
      </text>

      {/* Break-even line at y = 0.513 (1 / (1 + 0.95)) */}
      <line
        x1={scaleX(domainLo)} y1={scaleY(0.513)}
        x2={scaleX(domainHi)} y2={scaleY(0.513)}
        stroke="#ffaa00" strokeWidth={0.8} opacity={0.4}
      />
      <text x={scaleX(domainHi) - 4} y={scaleY(0.513) - 4} fontSize={9} fill="#ffaa00" textAnchor="end" opacity={0.7}>
        digit break-even
      </text>

      {/* Axis labels */}
      <text x={W / 2} y={H - 8} fontSize={10} fill="var(--text-muted)" textAnchor="middle">
        Predicted win rate (model confidence)
      </text>
      <text x={12} y={H / 2} fontSize={10} fill="var(--text-muted)" textAnchor="middle"
            transform={`rotate(-90 12 ${H / 2})`}>
        Actual win rate (out-of-sample)
      </text>

      {/* Data points */}
      {bins.map((b, i) => {
        const r = 3 + 6 * Math.sqrt(b.count / maxCount);
        const c = STRATEGY_COLOR[b.strategy] || '#888';
        const isHovered = hovered === b;
        return (
          <circle
            key={i}
            cx={scaleX(clamp01(b.midConfidence, domainLo, domainHi))}
            cy={scaleY(clamp01(b.trueWinRate,    domainLo, domainHi))}
            r={isHovered ? r + 3 : r}
            fill={c}
            fillOpacity={isHovered ? 0.9 : 0.55}
            stroke={c}
            strokeWidth={isHovered ? 2 : 1}
            style={{ cursor: 'pointer', transition: 'r 0.1s, fill-opacity 0.1s' }}
            onMouseEnter={() => setHovered(b)}
            onMouseLeave={() => setHovered(null)}
          />
        );
      })}
    </svg>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'warn' | 'bad' }) {
  const color = tone === 'good' ? '#00d68f' : tone === 'warn' ? '#ffaa00' : tone === 'bad' ? '#ff4757' : '#fff';
  return (
    <div style={{
      padding: '8px 10px',
      background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 8,
    }}>
      <div style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{label}</div>
      <div style={{ fontSize: 14, fontWeight: 700, color, fontFamily: 'monospace', marginTop: 2 }}>{value}</div>
    </div>
  );
}

function Empty({ title, detail }: { title: string; detail: string }) {
  return (
    <div style={{
      padding: 28, textAlign: 'center',
      background: 'var(--surface)', border: '1px dashed var(--border-2)', borderRadius: 12,
    }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: '#fff', marginBottom: 6 }}>{title}</div>
      {detail && <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.55, maxWidth: 540, margin: '0 auto' }}>{detail}</div>}
    </div>
  );
}

function clamp01(v: number, lo = 0, hi = 1) { return Math.max(lo, Math.min(hi, v)); }
