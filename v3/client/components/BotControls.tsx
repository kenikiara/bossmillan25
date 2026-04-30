'use client';

import { useState } from 'react';
import { useScanner } from '@/lib/scannerContext';
import type { BotConfig } from '@/lib/types';

const ALL_STRATEGIES = ['MATCHES', 'DIFFERS', 'OVER', 'UNDER'] as const;
const STRATEGY_COLOR: Record<string, string> = {
  MATCHES: '#00d68f', DIFFERS: '#8b5cf6', OVER: '#00c8ff', UNDER: '#ff4757',
};

const DEFAULT_CONFIG: BotConfig = {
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
  const [config, setConfig] = useState<BotConfig>(DEFAULT_CONFIG);
  const [showConfig, setShowConfig] = useState(false);

  if (!derivConnected) return null;

  const running = botStatus?.running ?? false;
  const session = botStatus?.session;

  const upd = (key: keyof BotConfig, val: number) => setConfig(prev => ({ ...prev, [key]: val }));

  const toggleStrategy = (s: string) => {
    setConfig(prev => {
      const current = new Set(prev.strategies);
      if (current.has(s)) {
        if (current.size === 1) return prev; // keep at least one
        current.delete(s);
      } else {
        current.add(s);
      }
      return { ...prev, strategies: [...current] };
    });
  };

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
          background: running ? '#00d68f' : 'var(--text-muted)',
          boxShadow: running ? '0 0 8px #00d68f' : 'none',
          transition: 'all 0.3s',
        }} />
        <span style={{ fontSize: 11, fontWeight: 800, color: running ? '#00d68f' : 'var(--text-muted)', letterSpacing: '0.06em' }}>
          AUTO BOT
        </span>
      </div>

      {/* Strategy buttons */}
      <div style={{ display: 'flex', gap: 4 }}>
        {ALL_STRATEGIES.map(s => {
          const active = config.strategies.includes(s);
          return (
            <button
              key={s}
              onClick={() => !running && toggleStrategy(s)}
              disabled={running}
              style={{
                padding: '3px 8px', borderRadius: 5, fontSize: 10, fontWeight: 700,
                border: `1px solid ${active ? STRATEGY_COLOR[s] + '60' : 'var(--border)'}`,
                background: active ? STRATEGY_COLOR[s] + '18' : 'transparent',
                color: active ? STRATEGY_COLOR[s] : 'var(--text-muted)',
                cursor: running ? 'not-allowed' : 'pointer',
                opacity: running ? 0.5 : 1,
                transition: 'all 0.15s',
              }}
            >
              {s}
            </button>
          );
        })}
      </div>

      {/* Config toggle */}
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

      {/* Inline config */}
      {showConfig && !running && (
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

      {/* Start/Stop */}
      <button
        onClick={() => running ? stopBot() : startBot(config)}
        style={{
          padding: '6px 16px',
          background: running ? 'rgba(255,71,87,0.12)' : 'rgba(0,214,143,0.12)',
          border: `1px solid ${running ? '#ff475740' : '#00d68f40'}`,
          borderRadius: 7, cursor: 'pointer',
          fontSize: 11, fontWeight: 800,
          color: running ? '#ff4757' : '#00d68f',
          flexShrink: 0,
        }}
      >
        {running ? '⏹ Stop Bot' : '▶ Start Bot'}
      </button>

      {/* Session stats */}
      {session && session.runs > 0 && (
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 14, alignItems: 'center' }}>
          <Stat label="Runs" value={`${session.runs}/${config.maxRuns || '∞'}`} />
          <Stat label="W/L" value={`${session.wins}/${session.losses}`} color={session.wins >= session.losses ? '#00d68f' : '#ff4757'} />
          <Stat label="P&L" value={`${session.pnl >= 0 ? '+' : ''}${session.pnl.toFixed(2)}`} color={session.pnl >= 0 ? '#00d68f' : '#ff4757'} />
          <Stat label="Win%" value={`${session.winRate}%`} color={session.winRate >= 60 ? '#00d68f' : session.winRate >= 50 ? '#ffaa00' : '#ff4757'} />
          {session.consecutiveLosses >= 2 && (
            <div style={{
              fontSize: 10, fontWeight: 700, color: '#ffaa00',
              background: 'rgba(255,170,0,0.1)', border: '1px solid rgba(255,170,0,0.3)',
              borderRadius: 5, padding: '2px 7px',
            }}>
              ⚠ {session.consecutiveLosses} losses in a row
            </div>
          )}
        </div>
      )}
    </div>
  );
}
