'use client';

import { useState, useEffect, useCallback } from 'react';
import CalibrationChart from '@/components/CalibrationChart';
import Header from '@/components/Header';
import { useScanner } from '@/lib/scannerContext';

const SERVER = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3001';

interface Trade {
  id: string;
  symbol: string;
  strategy: string;
  digit?: number;
  barrier?: number;
  stake: number;
  profit: number | null;
  status: 'won' | 'lost' | 'pending' | 'inconclusive';
  mode?: string;
  calibratedWinRate?: number | null;
  timestamp: number;
}

interface Metrics {
  totalTrades: number;
  winRate: number;
  netPnL: number;
  sharpe: number | null;
  sortino: number | null;
  maxDrawdown: number;
  calmar: number | null;
  profitFactor: number | null;
  expectancy: number;
  avgWin: number;
  avgLoss: number;
}

function fmt(v: number | null, decimals = 2, suffix = '') {
  if (v === null || v === undefined) return '—';
  return v.toFixed(decimals) + suffix;
}

function MetricCard({ label, value, sub, positive }: { label: string; value: string; sub?: string; positive?: boolean }) {
  const color = positive === undefined ? 'text-white' : positive ? 'text-green-400' : 'text-red-400';
  return (
    <div className="glass p-4 text-center">
      <p className={`text-2xl font-mono font-bold ${color}`}>{value}</p>
      {sub && <p className="text-[11px] text-white/30 mt-0.5">{sub}</p>}
      <p className="mt-1 text-xs text-white/40">{label}</p>
    </div>
  );
}

const STRATEGY_COLOR: Record<string, string> = {
  MATCHES: 'text-cyan-400',
  DIFFERS: 'text-purple-400',
  OVER:    'text-green-400',
  UNDER:   'text-orange-400',
};

export default function HistoryPage() {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const { tradeHistory } = useScanner();

  const fetchTrades = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const d = await fetch(`${SERVER}/api/trades`).then(r => r.json());
      setTrades((d.trades ?? []).sort((a: Trade, b: Trade) => b.timestamp - a.timestamp));
      setMetrics(d.metrics ?? null);
      setError('');
    } catch {
      setError('Could not load trade history — is the server running?');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Initial load
  useEffect(() => { fetchTrades(); }, [fetchTrades]);

  // Refetch every time a new trade settles (tradeHistory is updated in scannerContext on trade_result)
  const tradeHistoryLen = tradeHistory.length;
  useEffect(() => {
    if (tradeHistoryLen > 0) fetchTrades(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tradeHistoryLen]);

  const settled = trades.filter(t => t.status === 'won' || t.status === 'lost');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      <Header />
      <div className="flex flex-1 flex-col overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 py-8 sm:py-10">
        <div className="mb-8 flex items-start justify-between gap-4">
          <div>
            <h1 className="mb-1 text-2xl font-bold text-white">Trade History</h1>
            <p className="text-sm text-white/40">Log of all executed trades and performance metrics.</p>
          </div>
          <button
            onClick={() => fetchTrades(true)}
            disabled={refreshing}
            className="shrink-0 rounded-lg border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-white/60 transition hover:bg-white/10 disabled:opacity-40"
          >
            {refreshing ? 'Refreshing…' : '↺ Refresh'}
          </button>
        </div>

        {error && (
          <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            {error}
          </div>
        )}

        {/* Primary summary row */}
        <div className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <MetricCard label="Total trades" value={metrics ? String(metrics.totalTrades) : '—'} />
          <MetricCard
            label="Win rate"
            value={metrics ? fmt(metrics.winRate, 1, '%') : '—'}
            sub="break-even ≈ 51.3%"
            positive={metrics ? metrics.winRate >= 51.3 : undefined}
          />
          <MetricCard
            label="Net P/L"
            value={metrics ? (metrics.netPnL >= 0 ? '+' : '') + fmt(metrics.netPnL) : '—'}
            positive={metrics ? metrics.netPnL >= 0 : undefined}
          />
          <MetricCard
            label="Profit factor"
            value={metrics && metrics.profitFactor !== null ? fmt(metrics.profitFactor, 2) : '—'}
            sub="wins / losses gross"
            positive={metrics && metrics.profitFactor !== null ? (metrics.profitFactor ?? 0) >= 1 : undefined}
          />
        </div>

        {/* Risk-adjusted metrics row */}
        <div className="mb-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <MetricCard
            label="Sharpe ratio"
            value={metrics && metrics.sharpe !== null ? fmt(metrics.sharpe, 3) : '—'}
            sub="annualized"
            positive={metrics && metrics.sharpe !== null ? metrics.sharpe >= 1 : undefined}
          />
          <MetricCard
            label="Sortino ratio"
            value={metrics && metrics.sortino !== null ? fmt(metrics.sortino, 3) : '—'}
            sub="downside dev"
            positive={metrics && metrics.sortino !== null ? metrics.sortino >= 1 : undefined}
          />
          <MetricCard
            label="Max drawdown"
            value={metrics ? `-${fmt(metrics.maxDrawdown)}` : '—'}
            sub="peak-to-trough"
            positive={metrics ? metrics.maxDrawdown === 0 : undefined}
          />
          <MetricCard
            label="Expectancy / trade"
            value={metrics ? (metrics.expectancy >= 0 ? '+' : '') + fmt(metrics.expectancy, 3) : '—'}
            sub={`avg win ${fmt(metrics?.avgWin ?? null)} / loss ${fmt(metrics?.avgLoss ?? null)}`}
            positive={metrics ? metrics.expectancy >= 0 : undefined}
          />
        </div>

        {/* Calibration chart — the credibility piece */}
        <div className="mb-6">
          <CalibrationChart />
        </div>

        {/* Trade log */}
        {loading ? (
          <div className="glass p-10 text-center text-sm text-white/30">Loading...</div>
        ) : trades.length === 0 ? (
          <div className="glass p-10 text-center">
            <div className="mb-3 text-4xl opacity-20">📋</div>
            <h3 className="mb-1 text-base font-semibold text-white/40">No trades recorded yet</h3>
            <p className="text-sm text-white/25">
              Trades appear here once auto-trading places and settles contracts. Data is persisted to
              the server and survives restarts.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-white/[0.06]">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/[0.06] text-xs text-white/30 uppercase tracking-widest">
                  <th className="px-4 py-3 text-left">Time</th>
                  <th className="px-4 py-3 text-left">Symbol</th>
                  <th className="px-4 py-3 text-left">Strategy</th>
                  <th className="px-4 py-3 text-left">Mode</th>
                  <th className="px-4 py-3 text-right">Stake</th>
                  <th className="px-4 py-3 text-right">P/L</th>
                  <th className="px-4 py-3 text-center">Result</th>
                </tr>
              </thead>
              <tbody>
                {trades.slice(0, 200).map((t, i) => (
                  <tr key={t.id + i} className="border-b border-white/[0.04] hover:bg-white/[0.02] transition-colors">
                    <td className="px-4 py-3 font-mono text-xs text-white/40">
                      {new Date(t.timestamp).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-white/70">{t.symbol}</td>
                    <td className={`px-4 py-3 text-xs font-semibold ${STRATEGY_COLOR[t.strategy] ?? 'text-white/60'}`}>
                      {t.strategy}
                      {t.digit !== undefined && t.digit !== null && <span className="text-white/30 ml-1">#{t.digit}</span>}
                    </td>
                    <td className="px-4 py-3 text-xs text-white/40 capitalize">{t.mode ?? 'manual'}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-white/60">${t.stake.toFixed(2)}</td>
                    <td className={`px-4 py-3 text-right font-mono text-xs font-semibold
                      ${t.profit === null ? 'text-white/20' : t.profit >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                      {t.profit !== null ? (t.profit >= 0 ? '+' : '') + t.profit.toFixed(2) : '—'}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {t.status === 'won' && <span className="rounded-full bg-green-500/15 px-2 py-0.5 text-[11px] font-semibold text-green-400">WIN</span>}
                      {t.status === 'lost' && <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-semibold text-red-400">LOSS</span>}
                      {t.status === 'pending' && <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/30">...</span>}
                      {t.status === 'inconclusive' && <span className="rounded-full bg-yellow-500/15 px-2 py-0.5 text-[11px] text-yellow-400">N/A</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {trades.length > 200 && (
              <p className="px-4 py-3 text-xs text-white/30">Showing 200 of {trades.length} trades</p>
            )}
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
