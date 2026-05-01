'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useScanner } from '@/lib/scannerContext';
import type { BotConfig } from '@/lib/types';

const MODES = {
  manual: {
    label: 'Manual',
    color: '#888888',
    desc: 'Fixed stake, no automated filters.',
    rules: ['Fixed stake on every trade', 'Filter by strategy type', 'Min score threshold', 'Stops on consecutive loss limit'],
  },
  planA: {
    label: 'Plan A',
    color: '#00d68f',
    desc: 'Half-Kelly position sizing with win-rate gate.',
    rules: ['58%+ calibrated win rate gate', 'Half-Kelly stake sizing', 'Max 3 concurrent trades', '5% daily loss cap (auto-stop)'],
  },
  planB: {
    label: 'Plan B',
    color: '#00c8ff',
    desc: '3-layer filter: Stats + Regime + AI.',
    rules: ['65%+ win rate (Layer 1)', 'Regime detector (Layer 2)', 'AI analyst veto (Layer 3)', '1-hour cooldown after 2 losses'],
  },
} as const;

type ModeKey = keyof typeof MODES;

const STRAT_COLOR: Record<string, string> = {
  MATCHES: '#00d68f', DIFFERS: '#8b5cf6', OVER: '#00c8ff', UNDER: '#ff4757',
};
const ALL_STRATS = ['MATCHES', 'DIFFERS', 'OVER', 'UNDER'] as const;

const DEFAULT_CFG: BotConfig = {
  mode: 'manual', stake: 1, maxRuns: 10, stopLoss: 5,
  takeProfit: 10, minScore: 0.70, consecutiveLossLimit: 3,
  strategies: ['MATCHES', 'DIFFERS', 'OVER', 'UNDER'],
};

function Field({ label, disabled, children }: { label: string; disabled: boolean; children: React.ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, opacity: disabled ? 0.45 : 1 }}>
      <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>{label}</span>
      {children}
    </label>
  );
}

function NumInput({ value, min, step, disabled, onChange }: { value: number; min: number; step: number; disabled: boolean; onChange: (v: number) => void }) {
  return (
    <input
      type="number" min={min} step={step} value={value} disabled={disabled}
      onChange={e => onChange(Number(e.target.value))}
      style={{
        padding: '7px 10px', background: 'var(--surface-2)',
        border: '1px solid var(--border)', borderRadius: 7,
        color: '#fff', fontSize: 13, fontFamily: 'monospace',
        cursor: disabled ? 'default' : 'text', outline: 'none',
      }}
    />
  );
}

export default function AutoTradingPage() {
  const { botStatus, startBot, stopBot, derivConnected, account, tradeHistory } = useScanner();
  const [cfg, setCfg] = useState<BotConfig>(DEFAULT_CFG);
  const [expanded, setExpanded] = useState(false);
  const [err, setErr] = useState('');
  const [cdMins, setCdMins] = useState(0);

  const running = botStatus?.running ?? false;
  const session = botStatus?.session;
  const mode: ModeKey = running ? (botStatus?.mode ?? cfg.mode) : cfg.mode;
  const modeInfo = MODES[mode];

  const bankroll = session?.startingBankroll ?? 0;
  const dailyLoss = session?.dailyLoss ?? 0;
  const activeTrades = session?.activeTrades ?? 0;
  const consecLosses = session?.consecutiveLosses ?? 0;

  useEffect(() => {
    const until = session?.cooldownUntil ?? 0;
    if (!until) { setCdMins(0); return; }
    const tick = () => setCdMins(Math.max(0, Math.ceil((until - Date.now()) / 60_000)));
    tick();
    const t = setInterval(tick, 10_000);
    return () => clearInterval(t);
  }, [session?.cooldownUntil]);

  const set = (key: keyof BotConfig, val: number | string) =>
    setCfg(p => ({ ...p, [key]: val }));

  const toggleStrat = (s: string) =>
    setCfg(p => {
      const cur = new Set(p.strategies);
      if (cur.has(s)) { if (cur.size === 1) return p; cur.delete(s); }
      else cur.add(s);
      return { ...p, strategies: [...cur] };
    });

  const handleStart = async () => {
    setErr('');
    try { await startBot(cfg); }
    catch (e: unknown) { setErr(e instanceof Error ? e.message : 'Failed to start bot'); }
  };

  const botTrades = tradeHistory.filter(t => t.source === 'bot').slice(0, 15);

  if (!derivConnected) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <div className="glass max-w-sm w-full p-8 text-center">
          <div className="mb-4 text-4xl opacity-20">🤖</div>
          <p className="mb-2 font-bold text-white">Not connected to Deriv</p>
          <p className="mb-5 text-sm text-white/40">Connect your account in Settings to use auto-trading.</p>
          <Link
            href="/settings"
            className="inline-block rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-5 py-2.5 text-sm font-semibold text-cyan-400 hover:bg-cyan-500/20 transition-colors"
          >
            Go to Settings →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      <div className="mx-auto w-full max-w-6xl px-6 py-8">

        {/* Header */}
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h1 className="mb-1 text-2xl font-bold text-white">Auto-Trading</h1>
            <p className="text-sm text-white/40">
              {account
                ? `${account.fullname ?? account.loginid} · ${account.currency} ${account.balance.toFixed(2)}`
                : 'Configure and launch automated strategies.'}
            </p>
          </div>
          <div className="flex items-center gap-2.5 pt-1 flex-shrink-0">
            <div style={{
              width: 8, height: 8, borderRadius: '50%', flexShrink: 0,
              background: running ? modeInfo.color : '#333',
              boxShadow: running ? `0 0 10px ${modeInfo.color}` : 'none',
              transition: 'all 0.3s',
            }} />
            <span style={{ fontSize: 11, fontWeight: 800, color: running ? modeInfo.color : '#444', letterSpacing: '0.08em' }}>
              {running ? `${modeInfo.label.toUpperCase()} ACTIVE` : 'IDLE'}
            </span>
          </div>
        </div>

        {err && (
          <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            {err}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[1fr_360px]">

          {/* ── Left: Controls ── */}
          <div className="space-y-5">

            {/* Mode cards */}
            <div>
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-white/25">Strategy</p>
              <div className="grid gap-3 sm:grid-cols-3">
                {(Object.entries(MODES) as [ModeKey, typeof MODES[ModeKey]][]).map(([key, info]) => {
                  const sel = mode === key;
                  return (
                    <button
                      key={key}
                      disabled={running}
                      onClick={() => setCfg(p => ({ ...p, mode: key }))}
                      style={{
                        textAlign: 'left', cursor: running ? 'default' : 'pointer',
                        borderRadius: 14, padding: '16px',
                        border: `1px solid ${sel ? info.color + '45' : 'rgba(255,255,255,0.05)'}`,
                        background: sel ? info.color + '0d' : 'rgba(255,255,255,0.015)',
                        transition: 'border-color 0.15s, background 0.15s',
                        opacity: running && !sel ? 0.3 : 1,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 7 }}>
                        <div style={{
                          width: 7, height: 7, borderRadius: '50%', flexShrink: 0,
                          background: sel ? info.color : '#3a3a3a',
                          boxShadow: sel ? `0 0 6px ${info.color}` : 'none',
                          transition: 'all 0.15s',
                        }} />
                        <span style={{ fontSize: 11, fontWeight: 800, color: sel ? info.color : '#555', letterSpacing: '0.07em' }}>
                          {info.label.toUpperCase()}
                        </span>
                      </div>
                      <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.28)', lineHeight: 1.5, marginBottom: 9 }}>{info.desc}</p>
                      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
                        {info.rules.map(r => (
                          <li key={r} style={{ fontSize: 10, color: sel ? info.color + 'aa' : 'rgba(255,255,255,0.16)', display: 'flex', gap: 5, alignItems: 'flex-start' }}>
                            <span style={{ flexShrink: 0, marginTop: 1 }}>·</span>{r}
                          </li>
                        ))}
                      </ul>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Config panel */}
            <div className="glass p-5">
              <div className="mb-4 flex items-center justify-between">
                <p className="text-sm font-semibold text-white">Configuration</p>
                {!running && (
                  <button
                    onClick={() => setExpanded(v => !v)}
                    style={{ fontSize: 11, color: expanded ? '#00c8ff' : 'rgba(255,255,255,0.22)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                  >
                    {expanded ? '▲ Less' : '▼ More'}
                  </button>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={mode === 'manual' ? 'Stake ($)' : 'Min Stake ($)'} disabled={running}>
                  <NumInput value={cfg.stake} min={0.35} step={0.5} disabled={running} onChange={v => set('stake', v)} />
                </Field>
                <Field label="Max Runs (0 = unlimited)" disabled={running}>
                  <NumInput value={cfg.maxRuns} min={0} step={1} disabled={running} onChange={v => set('maxRuns', v)} />
                </Field>
              </div>

              {(expanded || running) && mode === 'manual' && (
                <div className="mt-4 space-y-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field label="Stop Loss ($)" disabled={running}>
                      <NumInput value={cfg.stopLoss} min={0} step={0.5} disabled={running} onChange={v => set('stopLoss', v)} />
                    </Field>
                    <Field label="Take Profit ($)" disabled={running}>
                      <NumInput value={cfg.takeProfit} min={0} step={0.5} disabled={running} onChange={v => set('takeProfit', v)} />
                    </Field>
                    <Field label="Max Consec. Losses" disabled={running}>
                      <NumInput value={cfg.consecutiveLossLimit} min={1} step={1} disabled={running} onChange={v => set('consecutiveLossLimit', v)} />
                    </Field>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>Min Signal Score</span>
                      <span style={{ fontSize: 12, fontWeight: 800, fontFamily: 'monospace', color: '#00d68f' }}>{Math.round(cfg.minScore * 100)}%</span>
                    </div>
                    <input
                      type="range" min={50} max={95} step={5}
                      value={Math.round(cfg.minScore * 100)} disabled={running}
                      onChange={e => set('minScore', Number(e.target.value) / 100)}
                      style={{ width: '100%', accentColor: '#00d68f', opacity: running ? 0.4 : 1, cursor: running ? 'default' : 'pointer' }}
                    />
                  </div>

                  <div>
                    <p style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 8 }}>Strategies</p>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {ALL_STRATS.map(s => {
                        const on = cfg.strategies.includes(s);
                        return (
                          <button key={s} disabled={running} onClick={() => toggleStrat(s)} style={{
                            padding: '4px 12px', borderRadius: 6, fontSize: 11, fontWeight: 700,
                            cursor: running ? 'default' : 'pointer',
                            border: `1px solid ${on ? STRAT_COLOR[s] + '55' : 'rgba(255,255,255,0.07)'}`,
                            background: on ? STRAT_COLOR[s] + '15' : 'transparent',
                            color: on ? STRAT_COLOR[s] : 'rgba(255,255,255,0.2)',
                            transition: 'all 0.15s',
                          }}>{s}</button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Start / Stop */}
            <button
              onClick={running ? () => stopBot() : handleStart}
              style={{
                width: '100%', padding: '15px',
                background: running ? 'rgba(255,71,87,0.08)' : `${modeInfo.color}15`,
                border: `1px solid ${running ? 'rgba(255,71,87,0.35)' : modeInfo.color + '35'}`,
                borderRadius: 14, cursor: 'pointer',
                fontSize: 14, fontWeight: 800, letterSpacing: '0.04em',
                color: running ? '#ff4757' : modeInfo.color,
                transition: 'all 0.15s',
              }}
            >
              {running ? '⏹  Stop Bot' : `▶  Start ${modeInfo.label}`}
            </button>
          </div>

          {/* ── Right: Stats + Feed ── */}
          <div className="space-y-5">

            {/* Session stats */}
            <div>
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-white/25">Session</p>

              {session && session.runs > 0 ? (
                <>
                  <div className="grid grid-cols-3 gap-2 mb-2">
                    {([
                      { label: 'Runs', val: `${session.runs}${cfg.maxRuns > 0 ? `/${cfg.maxRuns}` : ''}`, color: '#bbb' },
                      { label: 'Wins', val: String(session.wins), color: '#00d68f' },
                      { label: 'Losses', val: String(session.losses), color: '#ff4757' },
                      {
                        label: 'Win%',
                        val: `${session.winRate}%`,
                        color: session.winRate >= 60 ? '#00d68f' : session.winRate >= 50 ? '#ffaa00' : '#ff4757',
                      },
                      {
                        label: 'P&L',
                        val: `${session.pnl >= 0 ? '+' : ''}${session.pnl.toFixed(2)}`,
                        color: session.pnl >= 0 ? '#00d68f' : '#ff4757',
                      },
                      {
                        label: 'Daily Loss',
                        val: bankroll > 0 ? `${((dailyLoss / bankroll) * 100).toFixed(1)}%` : '—',
                        color: bankroll > 0 && dailyLoss / bankroll > 0.04 ? '#ff4757' : '#ffaa00',
                      },
                    ] as { label: string; val: string; color: string }[]).map(s => (
                      <div key={s.label} className="glass p-3 text-center">
                        <p style={{ fontSize: 16, fontWeight: 800, fontFamily: 'monospace', color: s.color, lineHeight: 1 }}>{s.val}</p>
                        <p style={{ fontSize: 9, color: 'rgba(255,255,255,0.22)', textTransform: 'uppercase', letterSpacing: '0.07em', marginTop: 4 }}>{s.label}</p>
                      </div>
                    ))}
                  </div>

                  {activeTrades > 0 && (
                    <div style={{ padding: '7px 12px', borderRadius: 8, marginBottom: 6, background: `${modeInfo.color}0c`, border: `1px solid ${modeInfo.color}30`, fontSize: 11, color: modeInfo.color, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7 }}>
                      <div style={{ width: 6, height: 6, borderRadius: '50%', background: modeInfo.color, flexShrink: 0 }} />
                      {activeTrades} contract{activeTrades > 1 ? 's' : ''} awaiting settlement
                    </div>
                  )}

                  {consecLosses >= 2 && !cdMins && (
                    <div style={{ padding: '7px 12px', borderRadius: 8, marginBottom: 6, background: 'rgba(255,170,0,0.07)', border: '1px solid rgba(255,170,0,0.22)', fontSize: 11, color: '#ffaa00', fontWeight: 700 }}>
                      ⚠ {consecLosses} consecutive losses
                    </div>
                  )}

                  {cdMins > 0 && (
                    <div style={{ padding: '7px 12px', borderRadius: 8, marginBottom: 6, background: 'rgba(0,200,255,0.07)', border: '1px solid rgba(0,200,255,0.22)', fontSize: 11, color: '#00c8ff', fontWeight: 700 }}>
                      ⏳ Plan B cooldown — {cdMins}m remaining
                    </div>
                  )}
                </>
              ) : (
                <div className="glass p-5 text-center text-sm text-white/25">
                  {running ? 'Waiting for first signal…' : 'Start the bot to see session stats.'}
                </div>
              )}
            </div>

            {/* Recent trades */}
            <div>
              <div className="mb-3 flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/25">Recent Bot Trades</p>
                {botTrades.length > 0 && (
                  <Link href="/history" className="text-[11px] text-white/25 hover:text-white/50 transition-colors">
                    Full history →
                  </Link>
                )}
              </div>

              {botTrades.length === 0 ? (
                <div className="glass p-5 text-center text-sm text-white/25">No trades this session yet.</div>
              ) : (
                <div className="glass divide-y divide-white/[0.04]">
                  {botTrades.map((t, i) => (
                    <div key={t.id + i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 14px' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 11, fontWeight: 700, color: STRAT_COLOR[t.strategy] ?? '#aaa' }}>{t.strategy}</span>
                          <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.22)', fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.symbol}</span>
                        </div>
                        <p style={{ fontSize: 9, color: 'rgba(255,255,255,0.16)', marginTop: 1 }}>{new Date(t.timestamp).toLocaleTimeString()}</p>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <p style={{ fontSize: 13, fontWeight: 800, fontFamily: 'monospace', color: t.profit >= 0 ? '#00d68f' : '#ff4757' }}>
                          {t.profit >= 0 ? '+' : ''}{t.profit.toFixed(2)}
                        </p>
                        <p style={{ fontSize: 9, color: 'rgba(255,255,255,0.18)', fontFamily: 'monospace' }}>${t.stake.toFixed(2)}</p>
                      </div>
                      <div style={{ flexShrink: 0 }}>
                        <span style={{
                          fontSize: 10, fontWeight: 700, borderRadius: 5, padding: '2px 7px',
                          color: t.won ? '#00d68f' : '#ff4757',
                          background: t.won ? 'rgba(0,214,143,0.1)' : 'rgba(255,71,87,0.1)',
                          border: `1px solid ${t.won ? 'rgba(0,214,143,0.22)' : 'rgba(255,71,87,0.22)'}`,
                        }}>{t.won ? 'WIN' : 'LOSS'}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}
