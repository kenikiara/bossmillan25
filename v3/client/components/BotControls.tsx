'use client';

import { useEffect, useState } from 'react';
import { useScanner } from '@/lib/scannerContext';
import { usePreferences } from '@/lib/preferences';
import type { BotConfig } from '@/lib/types';

const ALL_STRATEGIES = ['MATCHES', 'DIFFERS', 'OVER', 'UNDER', 'EVEN', 'ODD'] as const;
const STRATEGY_COLOR: Record<string, string> = {
  MATCHES: '#00d68f', DIFFERS: '#8b5cf6', OVER: '#00c8ff', UNDER: '#ff4757',
  EVEN: '#f59e0b', ODD: '#ec4899',
};

const MODE_INFO = {
  manual: { label: 'Manual', color: '#888', desc: 'Fixed stake, no filters' },
  planA:  { label: 'Plan A', color: '#00d68f', desc: 'Half-Kelly · 58% win rate gate · 3-trade max · 5% daily loss cap' },
  planB:  { label: 'Plan B', color: '#00c8ff', desc: '3-layer filter (Stats + Regime + AI) · 65% gate · 1 trade max · 5-min hold' },
} as const;

const DEFAULT_CONFIG: BotConfig = {
  mode: 'manual',
  stake: 1,
  maxRuns: 10,
  stopLoss: 5,
  takeProfit: 10,
  minScore: 0.70,
  consecutiveLossLimit: 3,
  strategies: ['MATCHES', 'DIFFERS', 'OVER', 'UNDER', 'EVEN', 'ODD'],
};

function Stat({ label, value, color = '#fff' }: { label: string; value: string; color?: string }) {
  return (
    <div style={{ textAlign: 'center', minWidth: 52 }}>
      <div style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 1 }}>{label}</div>
      <div style={{ fontSize: 13, fontWeight: 800, color, fontFamily: 'monospace' }}>{value}</div>
    </div>
  );
}

export default function BotControls() {
  const { botStatus, startBot, stopBot, derivConnected, tradeHistory, account, currentTrade } = useScanner();
  const { prefs, setPref } = usePreferences();
  const [config, setConfig] = useState<BotConfig>(DEFAULT_CONFIG);
  const [showConfig, setShowConfig] = useState(false);

  // Seed config from saved preferences on mount, then keep prefs and config
  // bidirectionally synced so changes here persist across sessions.
  useEffect(() => {
    setConfig(c => ({
      ...c,
      mode: prefs.defaultPlanMode,
      stake: prefs.defaultStake,
      minScore: prefs.defaultMinScore,
      strategies: [...prefs.selectedStrategies],
    }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!derivConnected) return null;

  const running = botStatus?.running ?? false;
  const session = botStatus?.session;
  const activeMode = botStatus?.mode ?? config.mode;
  const modeInfo = MODE_INFO[activeMode];

  const upd = (key: keyof BotConfig, val: number | string) => {
    setConfig(prev => ({ ...prev, [key]: val }));
    if (key === 'stake' && typeof val === 'number')        setPref('defaultStake', val);
    else if (key === 'minScore' && typeof val === 'number') setPref('defaultMinScore', val);
    else if (key === 'mode' && typeof val === 'string')     setPref('defaultPlanMode', val as never);
  };

  const toggleStrategy = (s: string) => {
    setConfig(prev => {
      const current = new Set(prev.strategies);
      if (current.has(s)) {
        if (current.size === 1) return prev;
        current.delete(s);
      } else {
        current.add(s);
      }
      return { ...prev, strategies: [...current] };
    });
  };

  const cooldownRemaining = session?.cooldownUntil && session.cooldownUntil > Date.now()
    ? Math.ceil((session.cooldownUntil - Date.now()) / 60_000)
    : 0;

  // ── Running state: full P&L panel ────────────────────────────────
  if (running) {
    const s = session ?? { runs: 0, wins: 0, losses: 0, pnl: 0, consecutiveLosses: 0, winRate: 0, activeTrades: 0 };
    const recentBotTrades = tradeHistory.filter(t => t.source === 'bot').slice(0, 10);
    const pnlColor  = s.pnl >= 0 ? '#00d68f' : '#ff4757';
    const pnlGlow   = s.pnl >= 0 ? 'rgba(0,214,143,0.35)' : 'rgba(255,71,87,0.35)';
    const stopLoss  = config.stopLoss  || 0;
    const takeProfit = config.takeProfit || 0;
    const rangeTotal = stopLoss + takeProfit || 10;
    const pnlBarPct  = Math.max(0, Math.min(100, ((s.pnl + stopLoss) / rangeTotal) * 100));

    return (
      <div style={{
        background: 'var(--surface)', borderBottom: '1px solid var(--border)',
        padding: '10px 16px', flexShrink: 0,
      }}>
        {/* ── Row 1: status + account + stop button ── */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <div style={{
              width: 8, height: 8, borderRadius: '50%',
              background: modeInfo.color,
              boxShadow: `0 0 8px ${modeInfo.color}`,
              animation: 'pulse-ring 1.5s ease-out infinite',
            }} />
            <span style={{ fontSize: 11, fontWeight: 800, color: modeInfo.color, letterSpacing: '0.06em' }}>
              {modeInfo.label.toUpperCase()} BOT RUNNING
            </span>
          </div>

          {account && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                {account.loginid}
              </span>
              <span style={{
                fontSize: 11, fontWeight: 700, color: '#00c8ff',
                background: 'rgba(0,200,255,0.08)', border: '1px solid rgba(0,200,255,0.2)',
                borderRadius: 4, padding: '1px 7px', fontFamily: 'monospace',
              }}>
                {account.balance.toFixed(2)} {account.currency}
              </span>
            </div>
          )}

          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}>
            {cooldownRemaining > 0 && (
              <span style={{ fontSize: 10, fontWeight: 700, color: '#00c8ff', background: 'rgba(0,200,255,0.1)', border: '1px solid rgba(0,200,255,0.25)', borderRadius: 4, padding: '2px 7px' }}>
                ⏸ Cooldown {cooldownRemaining}m
              </span>
            )}
            {!cooldownRemaining && s.consecutiveLosses >= 2 && (
              <span style={{ fontSize: 10, fontWeight: 700, color: '#ffaa00', background: 'rgba(255,170,0,0.1)', border: '1px solid rgba(255,170,0,0.25)', borderRadius: 4, padding: '2px 7px' }}>
                ⚠ {s.consecutiveLosses} losses in a row
              </span>
            )}
            <button
              onClick={() => stopBot()}
              style={{
                padding: '5px 14px', background: 'rgba(255,71,87,0.12)',
                border: '1px solid rgba(255,71,87,0.4)', borderRadius: 6,
                cursor: 'pointer', fontSize: 11, fontWeight: 800, color: '#ff4757',
              }}
            >
              ⏹ Stop Bot
            </button>
          </div>
        </div>

        {/* ── Live trade reasoning ── */}
        {currentTrade && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10,
            padding: '6px 10px', borderRadius: 6,
            background: 'rgba(245,158,11,0.07)', border: '1px solid rgba(245,158,11,0.25)',
          }}>
            <div style={{
              width: 6, height: 6, borderRadius: '50%', background: '#f59e0b', flexShrink: 0,
              boxShadow: '0 0 6px rgba(245,158,11,0.8)', animation: 'pulse-ring 1s ease-out infinite',
            }} />
            <span style={{ fontSize: 10, fontWeight: 800, color: '#f59e0b', letterSpacing: '0.06em' }}>LIVE</span>
            <span style={{ fontSize: 10, color: '#fff', fontFamily: 'monospace', fontWeight: 700 }}>
              {currentTrade.strategy}
              {currentTrade.digit != null ? ` · digit ${currentTrade.digit}` : ''}
              {(currentTrade.barrier != null && currentTrade.digit == null) ? ` · barrier ${currentTrade.barrier}` : ''}
            </span>
            <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
              ${currentTrade.stake.toFixed(2)} stake
            </span>
            {currentTrade.calibratedWinRate != null && (
              <span style={{
                fontSize: 10, fontWeight: 700, fontFamily: 'monospace',
                color: currentTrade.calibratedWinRate >= 0.65 ? '#00d68f' : currentTrade.calibratedWinRate >= 0.55 ? '#ffaa00' : '#aaa',
              }}>
                {Math.round(currentTrade.calibratedWinRate * 100)}% win rate
              </span>
            )}
            {currentTrade.signalScore > 0 && (
              <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                · signal {Math.round(currentTrade.signalScore * 100)}%
              </span>
            )}
            <span style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
              {currentTrade.symbol}
            </span>
          </div>
        )}

        {/* ── Row 2: stats + P&L ── */}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 20 }}>

          {/* Stat blocks */}
          <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexShrink: 0 }}>
            <Stat label="Runs"  value={`${s.runs}/${config.maxRuns || '∞'}`} />
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 3 }}>W / L</div>
              <div style={{ fontSize: 13, fontWeight: 800, fontFamily: 'monospace', color: s.wins >= s.losses ? '#00d68f' : '#ff4757', marginBottom: 3 }}>
                {s.wins} / {s.losses}
              </div>
              {/* W/L split bar */}
              <div style={{ display: 'flex', height: 3, borderRadius: 2, overflow: 'hidden', width: 48 }}>
                <div style={{ flex: Math.max(s.wins, 0.5), background: '#00d68f', transition: 'flex 0.5s' }} />
                <div style={{ flex: Math.max(s.losses, 0.5), background: '#ff4757', transition: 'flex 0.5s' }} />
              </div>
            </div>
            <Stat label="Win%" value={`${s.winRate ?? 0}%`} color={(s.winRate ?? 0) >= 60 ? '#00d68f' : (s.winRate ?? 0) >= 50 ? '#ffaa00' : '#ff4757'} />
            {s.dailyLoss !== undefined && s.startingBankroll && s.startingBankroll > 0 && (
              <Stat label="Daily%" value={`${(s.dailyLoss / s.startingBankroll * 100).toFixed(1)}%`} color={s.dailyLoss / s.startingBankroll > 0.04 ? '#ff4757' : '#ffaa00'} />
            )}
          </div>

          {/* P&L + progress bar */}
          <div style={{ flex: 1, minWidth: 160 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 2 }}>
              <span style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Session</span>
              <span style={{
                fontSize: 20, fontWeight: 900, fontFamily: 'monospace', color: pnlColor,
                textShadow: `0 0 12px ${pnlGlow}`,
              }}>
                {s.pnl >= 0 ? '+' : ''}{s.pnl.toFixed(2)}
              </span>
              <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace' }}>{account?.currency ?? ''}</span>
            </div>
            {s.dailyPnl !== undefined && (
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 5, marginBottom: 5 }}>
                <span style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Today</span>
                <span style={{
                  fontSize: 13, fontWeight: 800, fontFamily: 'monospace',
                  color: s.dailyPnl >= 0 ? '#00d68f' : '#ff4757',
                }}>
                  {s.dailyPnl >= 0 ? '+' : ''}{s.dailyPnl.toFixed(2)}
                </span>
                <span style={{ fontSize: 9, color: 'var(--text-muted)', fontFamily: 'monospace' }}>{account?.currency ?? ''}</span>
              </div>
            )}


            {/* P&L progress bar between stop loss and take profit */}
            {(stopLoss > 0 || takeProfit > 0) && (
              <div>
                <div style={{ position: 'relative', height: 6, background: 'var(--surface-2)', borderRadius: 3, overflow: 'hidden', marginBottom: 3 }}>
                  <div style={{
                    position: 'absolute', left: 0, top: 0, height: '100%',
                    width: `${pnlBarPct}%`,
                    background: s.pnl >= 0
                      ? `linear-gradient(90deg, #444 ${(stopLoss/rangeTotal*100).toFixed(0)}%, #00d68f 100%)`
                      : `linear-gradient(90deg, #ff4757 0%, #444 ${(stopLoss/rangeTotal*100).toFixed(0)}%)`,
                    borderRadius: 3, transition: 'width 0.5s ease',
                  }} />
                  {/* Zero marker */}
                  <div style={{
                    position: 'absolute', top: 0, bottom: 0,
                    left: `${(stopLoss / rangeTotal * 100).toFixed(0)}%`,
                    width: 1, background: 'rgba(255,255,255,0.3)',
                  }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                  <span style={{ color: '#ff4757' }}>-{stopLoss}</span>
                  <span>0</span>
                  <span style={{ color: '#00d68f' }}>+{takeProfit}</span>
                </div>
              </div>
            )}
          </div>

          {/* Recent trade dots */}
          {recentBotTrades.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
              <span style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Recent</span>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: 100 }}>
                {[...recentBotTrades].reverse().map(t => (
                  <div
                    key={t.id}
                    title={`${t.strategy}${t.digit != null ? ` d:${t.digit}` : ''} ${t.won ? '+' : ''}${t.profit.toFixed(2)}`}
                    style={{
                      width: 9, height: 9, borderRadius: '50%', flexShrink: 0,
                      background: t.won ? '#00d68f' : '#ff4757',
                      boxShadow: t.won ? '0 0 5px rgba(0,214,143,0.7)' : '0 0 5px rgba(255,71,87,0.7)',
                    }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── Idle state: compact controls ─────────────────────────────────
  return (
    <div style={{
      background: 'var(--surface)', borderBottom: '1px solid var(--border)',
      padding: '8px 14px', display: 'flex', alignItems: 'center', gap: 12,
      flexWrap: 'wrap', minHeight: 52, flexShrink: 0,
    }}>
      {/* Status indicator */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
        <div style={{
          width: 8, height: 8, borderRadius: '50%',
          background: running ? modeInfo.color : 'var(--text-muted)',
          boxShadow: running ? `0 0 8px ${modeInfo.color}` : 'none',
          transition: 'all 0.3s',
        }} />
        <span style={{ fontSize: 11, fontWeight: 800, color: running ? modeInfo.color : 'var(--text-muted)', letterSpacing: '0.06em' }}>
          {running ? `${modeInfo.label.toUpperCase()} BOT` : 'AUTO BOT'}
        </span>
      </div>

      {/* Mode selector */}
      {!running && (
        <div style={{ display: 'flex', gap: 3, background: 'var(--surface-2)', borderRadius: 7, padding: 2 }}>
          {(['manual', 'planA', 'planB'] as const).map(m => {
            const info = MODE_INFO[m];
            const active = config.mode === m;
            return (
              <button
                key={m}
                onClick={() => upd('mode', m)}
                title={info.desc}
                style={{
                  padding: '3px 9px', borderRadius: 5, fontSize: 10, fontWeight: 700,
                  border: `1px solid ${active ? info.color + '50' : 'transparent'}`,
                  background: active ? info.color + '18' : 'transparent',
                  color: active ? info.color : 'var(--text-muted)',
                  cursor: 'pointer', transition: 'all 0.15s',
                }}
              >
                {info.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Strategy filters (only relevant for manual mode) */}
      {config.mode === 'manual' && !running && (
        <div style={{ display: 'flex', gap: 4 }}>
          {ALL_STRATEGIES.map(s => {
            const active = config.strategies.includes(s);
            return (
              <button
                key={s}
                onClick={() => toggleStrategy(s)}
                style={{
                  padding: '3px 8px', borderRadius: 5, fontSize: 10, fontWeight: 700,
                  border: `1px solid ${active ? STRATEGY_COLOR[s] + '60' : 'var(--border)'}`,
                  background: active ? STRATEGY_COLOR[s] + '18' : 'transparent',
                  color: active ? STRATEGY_COLOR[s] : 'var(--text-muted)',
                  cursor: 'pointer', transition: 'all 0.15s',
                }}
              >
                {s}
              </button>
            );
          })}
        </div>
      )}

      {/* Plan A/B description when selected */}
      {!running && config.mode !== 'manual' && (
        <span style={{ fontSize: 10, color: 'var(--text-muted)', maxWidth: 260 }}>
          {modeInfo.desc}
        </span>
      )}

      {/* Config toggle (only for manual mode) */}
      {config.mode === 'manual' && (
        <button
          onClick={() => setShowConfig(v => !v)}
          disabled={running}
          style={{
            padding: '4px 9px', background: showConfig ? 'var(--surface-2)' : 'transparent',
            border: '1px solid var(--border)', borderRadius: 6,
            cursor: running ? 'not-allowed' : 'pointer',
            fontSize: 10, color: 'var(--text-muted)',
            opacity: running ? 0.4 : 1,
          }}
        >
          ⚙ Config
        </button>
      )}

      {/* Inline config (manual mode only) */}
      {showConfig && !running && config.mode === 'manual' && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          {([
            { label: 'Stake $', key: 'stake', min: 0.35, step: 0.5 },
            { label: 'Max Runs', key: 'maxRuns', min: 1, step: 1 },
            { label: 'Stop Loss $', key: 'stopLoss', min: 0, step: 1 },
            { label: 'Take Profit $', key: 'takeProfit', min: 0, step: 1 },
            { label: 'Max Losses', key: 'consecutiveLossLimit', min: 1, step: 1 },
          ] as { label: string; key: keyof BotConfig; min: number; step: number }[]).map(({ label, key, min, step }) => (
            <label key={key} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>{label}</span>
              <input
                type="number" min={min} step={step}
                value={config[key] as number}
                onChange={e => upd(key, Number(e.target.value))}
                style={{
                  width: 58, padding: '3px 6px', background: 'var(--surface-2)',
                  border: '1px solid var(--border)', borderRadius: 5,
                  color: '#fff', fontSize: 12, fontFamily: 'monospace',
                }}
              />
            </label>
          ))}
          <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
              Min Score: {Math.round(config.minScore * 100)}%
            </span>
            <input
              type="range" min={50} max={95} step={5}
              value={Math.round(config.minScore * 100)}
              onChange={e => upd('minScore', Number(e.target.value) / 100)}
              style={{ width: 80, accentColor: '#00d68f', marginTop: 2 }}
            />
          </label>
        </div>
      )}

      {/* Plan A/B stake input */}
      {!running && config.mode !== 'manual' && (
        <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>Min Stake $</span>
          <input
            type="number" min={0.35} step={0.5}
            value={config.stake}
            onChange={e => upd('stake', Number(e.target.value))}
            style={{
              width: 58, padding: '3px 6px', background: 'var(--surface-2)',
              border: '1px solid var(--border)', borderRadius: 5,
              color: '#fff', fontSize: 12, fontFamily: 'monospace',
            }}
          />
        </label>
      )}

      {/* Start bot */}
      <button
        onClick={() => startBot(config)}
        style={{
          padding: '6px 16px',
          background: `${modeInfo.color}1e`,
          border: `1px solid ${modeInfo.color}40`,
          borderRadius: 7, cursor: 'pointer',
          fontSize: 11, fontWeight: 800,
          color: modeInfo.color, flexShrink: 0,
        }}
      >
        ▶ Start {modeInfo.label}
      </button>
    </div>
  );
}


