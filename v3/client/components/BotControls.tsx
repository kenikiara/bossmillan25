'use client';

import { useEffect, useState } from 'react';
import { useScanner } from '@/lib/scannerContext';
import { usePreferences } from '@/lib/preferences';
import type { BotConfig } from '@/lib/types';

const ALL_STRATEGIES = ['MATCHES', 'DIFFERS', 'OVER', 'UNDER'] as const;
const STRATEGY_COLOR: Record<string, string> = {
  MATCHES: '#00d68f', DIFFERS: '#8b5cf6', OVER: '#00c8ff', UNDER: '#ff4757',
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
  strategies: ['MATCHES', 'DIFFERS', 'OVER', 'UNDER'],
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
  const { botStatus, startBot, stopBot, derivConnected } = useScanner();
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

      {/* Start/Stop */}
      <button
        onClick={() => running ? stopBot() : startBot(config)}
        style={{
          padding: '6px 16px',
          background: running ? 'rgba(255,71,87,0.12)' : `${modeInfo.color}1e`,
          border: `1px solid ${running ? '#ff475740' : modeInfo.color + '40'}`,
          borderRadius: 7, cursor: 'pointer',
          fontSize: 11, fontWeight: 800,
          color: running ? '#ff4757' : modeInfo.color,
          flexShrink: 0,
        }}
      >
        {running ? '⏹ Stop Bot' : `▶ Start ${modeInfo.label}`}
      </button>

      {/* Session stats */}
      {session && session.runs > 0 && (
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 14, alignItems: 'center' }}>
          <Stat label="Runs" value={`${session.runs}/${config.maxRuns || '∞'}`} />
          <Stat label="W/L" value={`${session.wins}/${session.losses}`} color={session.wins >= session.losses ? '#00d68f' : '#ff4757'} />
          <Stat label="P&L" value={`${session.pnl >= 0 ? '+' : ''}${session.pnl.toFixed(2)}`} color={session.pnl >= 0 ? '#00d68f' : '#ff4757'} />
          <Stat label="Win%" value={`${session.winRate}%`} color={session.winRate >= 60 ? '#00d68f' : session.winRate >= 50 ? '#ffaa00' : '#ff4757'} />
          {session.dailyLoss !== undefined && session.startingBankroll && session.startingBankroll > 0 && (
            <Stat
              label="Daily loss"
              value={`${(session.dailyLoss / session.startingBankroll * 100).toFixed(1)}%`}
              color={session.dailyLoss / session.startingBankroll > 0.04 ? '#ff4757' : '#ffaa00'}
            />
          )}
          {cooldownRemaining > 0 && (
            <div style={{
              fontSize: 10, fontWeight: 700, color: '#00c8ff',
              background: 'rgba(0,200,255,0.1)', border: '1px solid rgba(0,200,255,0.3)',
              borderRadius: 5, padding: '2px 7px',
            }}>
              Cooldown {cooldownRemaining}m
            </div>
          )}
          {!cooldownRemaining && session.consecutiveLosses >= 2 && (
            <div style={{
              fontSize: 10, fontWeight: 700, color: '#ffaa00',
              background: 'rgba(255,170,0,0.1)', border: '1px solid rgba(255,170,0,0.3)',
              borderRadius: 5, padding: '2px 7px',
            }}>
              {session.consecutiveLosses} losses in a row
            </div>
          )}
        </div>
      )}
    </div>
  );
}
