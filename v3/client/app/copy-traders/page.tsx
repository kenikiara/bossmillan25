'use client';

import { useEffect, useState, useCallback } from 'react';
import Header from '@/components/Header';
import { useScanner } from '@/lib/scannerContext';

const SERVER = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3001';

interface TraderStats {
  active_since?: number;
  avg_duration?: number;
  avg_loss?: number;
  avg_profit?: number;
  copiers?: number;
  last_12months_profitable_trades?: number;
  monthly_profitable_trades?: Record<string, number>;
  performance_probability?: number;
  total_trades?: number;
  trades_breakdown?: Record<string, number>;
  trades_profitable?: number;
  yearly_profitable_trades?: Record<string, number>;
}

interface ActiveTarget {
  traderTokenMasked: string;
  label: string;
  filters: { assets?: string[]; trade_types?: string[]; min_trade_stake?: number; max_trade_stake?: number };
  startedAt: string;
}

interface CopyListResponse {
  ok: boolean;
  traders?: Array<{ token: string; loginid: string; name?: string }>;
  copiers?: Array<{ loginid: string }>;
  localTargets?: ActiveTarget[];
  error?: string;
}

export default function CopyTradersPage() {
  const { derivConnected } = useScanner();

  // Lookup form
  const [token, setToken] = useState('');
  const [label, setLabel] = useState('');
  const [stats, setStats] = useState<TraderStats | null>(null);
  const [statsToken, setStatsToken] = useState<string>('');
  const [lookupErr, setLookupErr] = useState('');
  const [looking, setLooking] = useState(false);

  // Filters
  const [assets, setAssets] = useState('');
  const [tradeTypes, setTradeTypes] = useState('');
  const [minStake, setMinStake] = useState('');
  const [maxStake, setMaxStake] = useState('');

  // Active state
  const [active, setActive] = useState<ActiveTarget[]>([]);
  const [copierCount, setCopierCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const refreshActive = useCallback(async () => {
    if (!derivConnected) { setActive([]); return; }
    try {
      const r = await fetch(`${SERVER}/api/copy/list`);
      const d: CopyListResponse = await r.json();
      if (d.ok) {
        setActive(d.localTargets || []);
        setCopierCount(d.copiers?.length || 0);
      }
    } catch { /* ignore */ }
  }, [derivConnected]);

  useEffect(() => { refreshActive(); }, [refreshActive]);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token.trim()) return;
    setLooking(true);
    setLookupErr('');
    setStats(null);
    try {
      const r = await fetch(`${SERVER}/api/copy/stats`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ traderToken: token.trim() }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Lookup failed');
      setStats(d.statistics);
      setStatsToken(token.trim());
    } catch (err) {
      setLookupErr(err instanceof Error ? err.message : 'Lookup failed');
    } finally {
      setLooking(false);
    }
  };

  const handleStartCopy = async () => {
    if (!statsToken) return;
    setBusy(true);
    setActionMsg(null);
    const filters: ActiveTarget['filters'] = {};
    if (assets.trim())     filters.assets      = assets.split(',').map(s => s.trim()).filter(Boolean);
    if (tradeTypes.trim()) filters.trade_types = tradeTypes.split(',').map(s => s.trim()).filter(Boolean);
    if (minStake.trim())   filters.min_trade_stake = Number(minStake);
    if (maxStake.trim())   filters.max_trade_stake = Number(maxStake);
    try {
      const r = await fetch(`${SERVER}/api/copy/start`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ traderToken: statsToken, label: label || 'Trader', filters }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'copy_start rejected');
      setActionMsg('Copying started.');
      setToken(''); setLabel(''); setStats(null); setStatsToken('');
      setAssets(''); setTradeTypes(''); setMinStake(''); setMaxStake('');
      refreshActive();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Failed');
    } finally {
      setBusy(false);
      setTimeout(() => setActionMsg(null), 6_000);
    }
  };

  const handleStop = async (target: ActiveTarget) => {
    if (!confirm(`Stop copying ${target.label}?`)) return;
    // We don't have the full token client-side — server has it stored.
    // Pass the masked token; server will look up the matching local target.
    setBusy(true);
    setActionMsg(null);
    try {
      // Fetch full local list, find by mask, then stop. Cleaner: server endpoint
      // could accept the mask, but to keep the API symmetric we just look up
      // the mask→full mapping server-side. Since the masked tokens are unique
      // by construction (4 prefix + 4 suffix), we can pass it directly.
      const r = await fetch(`${SERVER}/api/copy/stop`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ traderToken: target.traderTokenMasked }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'copy_stop rejected');
      setActionMsg('Stopped.');
      refreshActive();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Failed');
    } finally {
      setBusy(false);
      setTimeout(() => setActionMsg(null), 6_000);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      <Header />
      <div style={{ flex: 1, overflowY: 'auto' }}>
        <div className="mx-auto w-full max-w-3xl px-6 py-10">
          <h1 className="mb-1 text-2xl font-bold text-white">Copy Traders</h1>
          <p className="mb-8 text-sm text-white/40">
            Mirror an existing Deriv trader&apos;s positions automatically. Look up performance first, set filters, then start copying.
          </p>

          {!derivConnected && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-4 mb-6 text-sm text-amber-300">
              Connect a Deriv account first (Settings → Connect with Deriv).
            </div>
          )}

          {/* Active copies */}
          <section className="mb-8">
            <div className="flex items-baseline justify-between mb-3">
              <h2 className="text-sm font-semibold text-white">Active copies</h2>
              <span className="text-[11px] text-white/40">
                {active.length} copying · {copierCount} copying you
              </span>
            </div>
            {active.length === 0 ? (
              <div className="glass p-5 text-sm text-white/40 text-center">No active copies. Use the form below to start one.</div>
            ) : (
              <div className="space-y-2">
                {active.map(t => (
                  <ActiveRow key={t.traderTokenMasked} target={t} onStop={() => handleStop(t)} disabled={busy} />
                ))}
              </div>
            )}
          </section>

          {/* Lookup form */}
          <section className="glass p-5 mb-6">
            <h2 className="text-sm font-semibold text-white mb-3">Look up a trader</h2>
            <form onSubmit={handleLookup} className="space-y-3">
              <div>
                <label className="text-xs text-white/40 uppercase tracking-wider block mb-1">Trader&apos;s read-only API token</label>
                <input
                  type="password"
                  value={token}
                  onChange={e => setToken(e.target.value)}
                  placeholder="The trader shares this with you out-of-band"
                  disabled={!derivConnected || looking}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder-white/20 focus:border-cyan-500/40 focus:outline-none font-mono disabled:opacity-40"
                />
              </div>
              <div>
                <label className="text-xs text-white/40 uppercase tracking-wider block mb-1">Label (your reference)</label>
                <input
                  type="text"
                  value={label}
                  onChange={e => setLabel(e.target.value)}
                  placeholder="e.g. Alex's high-vol strategy"
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder-white/20 focus:border-cyan-500/40 focus:outline-none"
                />
              </div>
              <button type="submit" disabled={!derivConnected || looking || !token.trim()}
                className="rounded-xl border border-cyan-500/30 px-4 py-2 text-sm text-cyan-400 hover:bg-cyan-500/10 transition-colors disabled:opacity-40">
                {looking ? 'Looking up…' : 'Look up performance'}
              </button>
            </form>
            {lookupErr && <p className="mt-3 text-sm text-red-400">{lookupErr}</p>}
          </section>

          {/* Stats card + start form */}
          {stats && (
            <section className="glass p-5 mb-6" style={{ border: '1px solid rgba(0,200,255,0.2)' }}>
              <h2 className="text-sm font-semibold text-white mb-3">Performance</h2>
              <StatsGrid stats={stats} />

              <h3 className="mt-6 mb-3 text-xs font-semibold text-white/60 uppercase tracking-wider">Filters (optional)</h3>
              <div className="grid grid-cols-2 gap-3">
                <FilterInput label="Assets (comma-separated)" placeholder="R_10, R_75" value={assets} onChange={setAssets} />
                <FilterInput label="Trade types" placeholder="DIGITMATCH, MULTUP" value={tradeTypes} onChange={setTradeTypes} />
                <FilterInput label="Min stake" placeholder="0.50" value={minStake} onChange={setMinStake} type="number" />
                <FilterInput label="Max stake" placeholder="10" value={maxStake} onChange={setMaxStake} type="number" />
              </div>

              <button onClick={handleStartCopy} disabled={busy}
                className="mt-5 w-full rounded-xl bg-cyan-500 py-3 font-semibold text-black hover:bg-cyan-400 transition-colors disabled:opacity-40">
                {busy ? 'Starting…' : 'Start copying this trader'}
              </button>
              {actionMsg && <p className={`mt-3 text-sm ${actionMsg === 'Copying started.' ? 'text-green-400' : 'text-red-400'}`}>{actionMsg}</p>}
            </section>
          )}

          <div className="glass p-5 text-sm text-white/40">
            <p className="font-semibold text-white/60 mb-2">How copy trading works on Deriv</p>
            <ol className="list-decimal pl-5 space-y-1.5 text-[13px] leading-relaxed">
              <li>The trader enables &quot;Allow copiers&quot; in their Deriv account settings (out-of-band, on Deriv&apos;s site).</li>
              <li>The trader shares their <strong>read-only</strong> API token with you. This token cannot place trades.</li>
              <li>You paste it above, review their public statistics, set per-trade stake bounds + asset/strategy filters.</li>
              <li>Click <em>Start copying</em>. From then on, every trade the trader places is mirrored to your account by Deriv directly — your filters constrain which trades.</li>
              <li>You can stop at any time. The trader cannot see who copies them at the individual level — only counts.</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Sub-components ───────────────────────────────────────────────────────────

function StatsGrid({ stats }: { stats: TraderStats }) {
  const winRate = stats.total_trades && stats.trades_profitable != null
    ? (stats.trades_profitable / stats.total_trades) * 100
    : null;
  const evPerTrade = stats.avg_profit != null && stats.avg_loss != null && winRate != null
    ? (winRate / 100) * stats.avg_profit - (1 - winRate / 100) * Math.abs(stats.avg_loss)
    : null;

  return (
    <div className="grid grid-cols-3 gap-3">
      <Stat label="Total trades"          value={stats.total_trades?.toLocaleString() ?? '—'} />
      <Stat label="Win rate"               value={winRate != null ? `${winRate.toFixed(1)}%` : '—'}
            tone={winRate == null ? 'neutral' : winRate >= 53 ? 'good' : winRate >= 50 ? 'warn' : 'bad'} />
      <Stat label="Performance probability"
            value={stats.performance_probability != null ? `${(stats.performance_probability * 100).toFixed(1)}%` : '—'}
            hint="Deriv's confidence the past performance is repeatable" />
      <Stat label="Avg profit"             value={stats.avg_profit != null ? `+${stats.avg_profit.toFixed(2)}` : '—'} tone="good" />
      <Stat label="Avg loss"               value={stats.avg_loss  != null ? stats.avg_loss.toFixed(2) : '—'} tone="bad" />
      <Stat label="Expected value/trade"   value={evPerTrade != null ? `${evPerTrade >= 0 ? '+' : ''}${evPerTrade.toFixed(2)}` : '—'}
            tone={evPerTrade == null ? 'neutral' : evPerTrade >= 0 ? 'good' : 'bad'} />
      <Stat label="Copiers"                value={stats.copiers?.toLocaleString() ?? '—'} />
      <Stat label="Active since"           value={stats.active_since != null ? new Date(stats.active_since * 1000).toISOString().slice(0, 10) : '—'} />
      <Stat label="Avg trade duration"     value={stats.avg_duration != null ? `${Math.round(stats.avg_duration)}s` : '—'} />
    </div>
  );
}

function Stat({ label, value, tone = 'neutral', hint }: {
  label: string; value: string; tone?: 'neutral' | 'good' | 'warn' | 'bad'; hint?: string;
}) {
  const color = tone === 'good' ? '#00d68f' : tone === 'warn' ? '#ffaa00' : tone === 'bad' ? '#ff4757' : '#fff';
  return (
    <div style={{
      padding: '10px 12px',
      background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 8,
    }} title={hint}>
      <div style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{label}</div>
      <div style={{ fontSize: 16, fontWeight: 700, color, fontFamily: 'monospace', marginTop: 2 }}>{value}</div>
    </div>
  );
}

function FilterInput({ label, placeholder, value, onChange, type = 'text' }: {
  label: string; placeholder: string; value: string; onChange: (v: string) => void; type?: string;
}) {
  return (
    <div>
      <label className="text-[10px] text-white/40 uppercase tracking-wider block mb-1">{label}</label>
      <input
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white placeholder-white/20 focus:border-cyan-500/40 focus:outline-none font-mono"
      />
    </div>
  );
}

function ActiveRow({ target, onStop, disabled }: { target: ActiveTarget; onStop: () => void; disabled?: boolean }) {
  return (
    <div style={{
      padding: '12px 14px',
      background: 'var(--surface)',
      border: '1px solid var(--border)',
      borderRadius: 10,
      display: 'flex', alignItems: 'center', gap: 14,
    }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 13, color: '#fff', fontWeight: 600 }}>{target.label}</div>
        <div style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace', marginTop: 2 }}>
          {target.traderTokenMasked} · since {new Date(target.startedAt).toISOString().slice(0, 10)}
          {target.filters?.assets?.length ? ` · ${target.filters.assets.join(', ')}` : ''}
          {target.filters?.min_trade_stake != null ? ` · ≥${target.filters.min_trade_stake}` : ''}
          {target.filters?.max_trade_stake != null ? ` · ≤${target.filters.max_trade_stake}` : ''}
        </div>
      </div>
      <button onClick={onStop} disabled={disabled}
        className="rounded-lg border border-red-500/30 px-3 py-1.5 text-xs text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-40">
        Stop
      </button>
    </div>
  );
}
