'use client';

import { useMemo } from 'react';
import { useScanner } from '@/lib/scannerContext';
import type { TradeRecord } from '@/lib/types';

const STRATEGY_COLOR: Record<string, string> = {
  MATCHES: '#00d68f', DIFFERS: '#8b5cf6', OVER: '#00c8ff', UNDER: '#ff4757',
};

function MiniChart({ trades }: { trades: TradeRecord[] }) {
  const points = useMemo(() => {
    let cum = 0;
    return trades.map(t => { cum += t.profit; return cum; });
  }, [trades]);

  if (points.length < 2) return (
    <div style={{ height: 160, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
      Place at least 2 trades to see the chart
    </div>
  );

  const W = 600, H = 140;
  const PAD = { l: 48, r: 16, t: 12, b: 24 };
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;

  const minY = Math.min(0, ...points);
  const maxY = Math.max(0, ...points);
  const rangeY = maxY - minY || 1;

  const xOf = (i: number) => PAD.l + (i / (points.length - 1)) * plotW;
  const yOf = (v: number) => PAD.t + plotH - ((v - minY) / rangeY) * plotH;
  const zeroY = yOf(0);

  // Build fill path (area under/above line)
  const linePoints = points.map((v, i) => `${xOf(i)},${yOf(v)}`).join(' ');

  // Current P&L color
  const finalPnl = points[points.length - 1];
  const lineColor = finalPnl >= 0 ? '#00d68f' : '#ff4757';

  // Grid lines
  const gridVals = [minY, minY + rangeY * 0.25, minY + rangeY * 0.5, minY + rangeY * 0.75, maxY];

  return (
    <div style={{ width: '100%', overflow: 'hidden' }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 160, display: 'block' }}>
        {/* Grid lines */}
        {gridVals.map((v, i) => (
          <g key={i}>
            <line x1={PAD.l} y1={yOf(v)} x2={W - PAD.r} y2={yOf(v)}
              stroke="rgba(255,255,255,0.05)" strokeWidth={1} />
            <text x={PAD.l - 4} y={yOf(v) + 4} textAnchor="end"
              fontSize={9} fill="rgba(255,255,255,0.3)">
              {v >= 0 ? '+' : ''}{v.toFixed(2)}
            </text>
          </g>
        ))}

        {/* Zero line */}
        <line x1={PAD.l} y1={zeroY} x2={W - PAD.r} y2={zeroY}
          stroke="rgba(255,255,255,0.2)" strokeWidth={1} strokeDasharray="4 3" />

        {/* Area fill */}
        <polyline
          points={[`${PAD.l},${zeroY}`, ...points.map((v, i) => `${xOf(i)},${yOf(v)}`), `${xOf(points.length - 1)},${zeroY}`].join(' ')}
          fill={lineColor}
          fillOpacity={0.08}
          stroke="none"
        />

        {/* P&L line */}
        <polyline points={linePoints} fill="none" stroke={lineColor} strokeWidth={2} strokeLinejoin="round" />

        {/* Data points */}
        {points.map((v, i) => (
          <circle key={i} cx={xOf(i)} cy={yOf(v)} r={3}
            fill={v >= 0 ? '#00d68f' : '#ff4757'} stroke="var(--bg)" strokeWidth={1.5} />
        ))}

        {/* X axis labels */}
        {[0, Math.floor((points.length - 1) / 2), points.length - 1].map(i => (
          <text key={i} x={xOf(i)} y={H - 4} textAnchor="middle"
            fontSize={9} fill="rgba(255,255,255,0.3)">
            #{i + 1}
          </text>
        ))}
      </svg>
    </div>
  );
}

function StrategyRow({ strategy, trades }: { strategy: string; trades: TradeRecord[] }) {
  const wins = trades.filter(t => t.won).length;
  const total = trades.length;
  const pnl = trades.reduce((a, t) => a + t.profit, 0);
  const winRate = total > 0 ? Math.round(wins / total * 100) : 0;
  const color = STRATEGY_COLOR[strategy] || '#fff';

  return (
    <div style={{
      display: 'grid', gridTemplateColumns: '80px 1fr 60px 60px 70px',
      alignItems: 'center', gap: 10, padding: '8px 0',
      borderBottom: '1px solid var(--border)',
    }}>
      <span style={{
        fontSize: 10, fontWeight: 700, color,
        background: color + '18', border: `1px solid ${color}30`,
        borderRadius: 4, padding: '2px 6px', textAlign: 'center',
      }}>{strategy}</span>

      {/* Win rate bar */}
      <div style={{ height: 6, background: 'var(--surface-3)', borderRadius: 3, overflow: 'hidden' }}>
        <div style={{
          height: '100%', width: `${winRate}%`,
          background: `linear-gradient(90deg, ${color}70, ${color})`,
          borderRadius: 3, transition: 'width 0.5s',
        }} />
      </div>

      <span style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'right', fontFamily: 'monospace' }}>
        {wins}/{total}
      </span>
      <span style={{ fontSize: 11, fontWeight: 700, textAlign: 'right', fontFamily: 'monospace',
        color: winRate >= 60 ? '#00d68f' : winRate >= 50 ? '#ffaa00' : '#ff4757' }}>
        {winRate}%
      </span>
      <span style={{ fontSize: 11, fontWeight: 700, textAlign: 'right', fontFamily: 'monospace',
        color: pnl >= 0 ? '#00d68f' : '#ff4757' }}>
        {pnl >= 0 ? '+' : ''}{pnl.toFixed(2)}
      </span>
    </div>
  );
}

export default function ProfitabilityChart() {
  const { tradeHistory } = useScanner();

  const stats = useMemo(() => {
    const total = tradeHistory.length;
    const wins = tradeHistory.filter(t => t.won).length;
    const pnl = tradeHistory.reduce((a, t) => a + t.profit, 0);
    const winRate = total > 0 ? Math.round(wins / total * 100) : 0;

    const byStrategy: Record<string, TradeRecord[]> = {};
    for (const t of tradeHistory) {
      if (!byStrategy[t.strategy]) byStrategy[t.strategy] = [];
      byStrategy[t.strategy].push(t);
    }

    const bySource = {
      bot: tradeHistory.filter(t => t.source === 'bot'),
      manual: tradeHistory.filter(t => t.source === 'manual'),
    };

    return { total, wins, pnl, winRate, byStrategy, bySource };
  }, [tradeHistory]);

  // Sorted by timestamp for chart
  const sortedTrades = useMemo(() =>
    [...tradeHistory].sort((a, b) => a.timestamp - b.timestamp),
    [tradeHistory]
  );

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
      {/* Summary cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
        {[
          { label: 'Total Trades', value: String(stats.total), color: '#fff' },
          { label: 'Win Rate', value: `${stats.winRate}%`, color: stats.winRate >= 60 ? '#00d68f' : stats.winRate >= 50 ? '#ffaa00' : '#ff4757' },
          { label: 'Total P&L', value: `${stats.pnl >= 0 ? '+' : ''}$${stats.pnl.toFixed(2)}`, color: stats.pnl >= 0 ? '#00d68f' : '#ff4757' },
          { label: 'Wins / Losses', value: `${stats.wins} / ${stats.total - stats.wins}`, color: '#fff' },
        ].map(({ label, value, color }) => (
          <div key={label} style={{
            background: 'var(--surface)', border: '1px solid var(--border)',
            borderRadius: 10, padding: '12px 14px',
          }}>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 4 }}>{label}</div>
            <div style={{ fontSize: 20, fontWeight: 800, color, fontFamily: 'monospace' }}>{value}</div>
          </div>
        ))}
      </div>

      {/* Cumulative P&L chart */}
      <div style={{
        background: 'var(--surface)', border: '1px solid var(--border)',
        borderRadius: 12, padding: '16px 14px', marginBottom: 20,
      }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 12 }}>
          📈 Cumulative P&L
          <span style={{ fontSize: 10, color: 'var(--text-muted)', marginLeft: 8, fontWeight: 400 }}>
            {sortedTrades.length} trades
          </span>
        </div>
        <MiniChart trades={sortedTrades} />
      </div>

      {/* Strategy breakdown */}
      <div style={{
        background: 'var(--surface)', border: '1px solid var(--border)',
        borderRadius: 12, padding: '16px 14px', marginBottom: 20,
      }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 12 }}>
          🎯 Performance by Strategy
        </div>
        {Object.entries(stats.byStrategy).length === 0 ? (
          <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>No trades yet. Start the bot or copy a trade.</p>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '80px 1fr 60px 60px 70px', gap: 10, marginBottom: 6 }}>
              {['Strategy', 'Win Rate', 'W/L', '%', 'P&L'].map(h => (
                <span key={h} style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em', textAlign: h === 'Strategy' ? 'left' : 'right' }}>{h}</span>
              ))}
            </div>
            {Object.entries(stats.byStrategy)
              .sort((a, b) => b[1].reduce((s, t) => s + t.profit, 0) - a[1].reduce((s, t) => s + t.profit, 0))
              .map(([strategy, trades]) => (
                <StrategyRow key={strategy} strategy={strategy} trades={trades} />
              ))}
          </>
        )}
      </div>

      {/* Bot vs Manual */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 20 }}>
        {[
          { label: '🤖 Bot Trades', trades: stats.bySource.bot },
          { label: '📋 Copy Trades', trades: stats.bySource.manual },
        ].map(({ label, trades }) => {
          const w = trades.filter(t => t.won).length;
          const pnl = trades.reduce((a, t) => a + t.profit, 0);
          return (
            <div key={label} style={{
              background: 'var(--surface)', border: '1px solid var(--border)',
              borderRadius: 10, padding: '12px 14px',
            }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#fff', marginBottom: 8 }}>{label}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {trades.length} trades · {w}/{trades.length} wins
              </div>
              <div style={{ fontSize: 18, fontWeight: 800, fontFamily: 'monospace', marginTop: 4,
                color: pnl >= 0 ? '#00d68f' : '#ff4757' }}>
                {pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}
              </div>
            </div>
          );
        })}
      </div>

      {/* Recent trade log */}
      {tradeHistory.length > 0 && (
        <div style={{
          background: 'var(--surface)', border: '1px solid var(--border)',
          borderRadius: 12, padding: '14px',
        }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 10 }}>📋 Recent Trades</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
            {tradeHistory.slice(0, 20).map((t, i) => (
              <div key={t.id + i} style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 11,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 13 }}>{t.won ? '✅' : '❌'}</span>
                  <span style={{ color: STRATEGY_COLOR[t.strategy] || '#fff', fontWeight: 700, fontSize: 10 }}>{t.strategy}</span>
                  <span style={{ color: 'var(--text-muted)' }}>{t.symbol}</span>
                  {t.digit !== undefined && <span style={{ color: '#fff' }}>→ {t.digit}</span>}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 9, color: 'var(--text-muted)', background: 'var(--surface-2)', borderRadius: 4, padding: '1px 5px' }}>
                    {t.source}
                  </span>
                  <span style={{ fontFamily: 'monospace', fontWeight: 700, color: t.profit >= 0 ? '#00d68f' : '#ff4757' }}>
                    {t.profit >= 0 ? '+' : ''}${t.profit.toFixed(2)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
