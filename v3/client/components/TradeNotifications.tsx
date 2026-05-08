'use client';

import { useEffect, useRef, useState } from 'react';
import { useScanner } from '@/lib/scannerContext';
import { playTradeSound } from '@/lib/tradeSounds';

type Toast = {
  id: string;
  won: boolean;
  strategy: string;
  symbol: string;
  profit: number;
  digit?: number;
  barrier?: number;
};

const STRATEGY_COLOR: Record<string, string> = {
  MATCHES: '#00d68f', DIFFERS: '#8b5cf6', OVER: '#00c8ff', UNDER: '#ff4757',
  EVEN: '#f59e0b', ODD: '#ec4899',
};

export default function TradeNotifications() {
  const { tradeHistory, botStatus } = useScanner();
  const prevLenRef   = useRef(0);
  const prevRunsRef  = useRef<number | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  // Play "placed" sound when the bot starts a new run (session.runs ticks up)
  useEffect(() => {
    const runs = botStatus?.session?.runs ?? null;
    if (runs === null) { prevRunsRef.current = null; return; }
    if (prevRunsRef.current !== null && runs > prevRunsRef.current) {
      playTradeSound('placed');
    }
    prevRunsRef.current = runs;
  }, [botStatus?.session?.runs]);

  // Play win/loss sound and show toast when trade result lands
  useEffect(() => {
    if (tradeHistory.length <= prevLenRef.current) {
      prevLenRef.current = tradeHistory.length;
      return;
    }
    const newCount = tradeHistory.length - prevLenRef.current;
    prevLenRef.current = tradeHistory.length;

    const incoming = tradeHistory.slice(0, newCount);
    for (const trade of incoming) {
      playTradeSound(trade.won ? 'win' : 'loss');

      const toast: Toast = {
        id: trade.id + '-' + Date.now(),
        won: trade.won,
        strategy: trade.strategy,
        symbol: trade.symbol,
        profit: trade.profit,
        digit: trade.digit,
        barrier: trade.barrier,
      };

      setToasts(prev => [toast, ...prev].slice(0, 5));
      setTimeout(() => setToasts(prev => prev.filter(t => t.id !== toast.id)), 4500);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tradeHistory.length]);

  if (toasts.length === 0) return null;

  return (
    <div style={{
      position: 'fixed', bottom: 24, right: 20, zIndex: 9999,
      display: 'flex', flexDirection: 'column-reverse', gap: 10,
      pointerEvents: 'none',
    }}>
      {toasts.map((t, i) => {
        const color = t.won ? '#00d68f' : '#ff4757';
        const stratColor = STRATEGY_COLOR[t.strategy] ?? '#888';
        return (
          <div
            key={t.id}
            style={{
              background: 'var(--surface, #1a1a2e)',
              border: `1px solid ${color}55`,
              borderLeft: `3px solid ${color}`,
              borderRadius: 8,
              padding: '10px 14px',
              minWidth: 220,
              boxShadow: `0 4px 20px rgba(0,0,0,0.5), 0 0 12px ${color}20`,
              opacity: i === 0 ? 1 : 0.75 - i * 0.12,
              transform: `translateY(${i * -2}px) scale(${1 - i * 0.02})`,
              transition: 'all 0.3s ease',
              display: 'flex', alignItems: 'center', gap: 10,
            }}
          >
            {/* Icon */}
            <div style={{
              width: 32, height: 32, borderRadius: '50%',
              background: `${color}18`,
              border: `1px solid ${color}44`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 14, flexShrink: 0,
            }}>
              {t.won ? '✓' : '✗'}
            </div>

            {/* Content */}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                <span style={{
                  fontSize: 10, fontWeight: 800, color,
                  textTransform: 'uppercase', letterSpacing: '0.08em',
                }}>
                  {t.won ? 'WIN' : 'LOSS'}
                </span>
                <span style={{
                  fontSize: 10, fontWeight: 700, color: stratColor,
                  background: `${stratColor}18`, borderRadius: 3,
                  padding: '1px 5px',
                }}>
                  {t.strategy}
                </span>
                {t.digit != null && (
                  <span style={{ fontSize: 10, color: 'var(--text-muted, #666)' }}>d:{t.digit}</span>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 11, color: 'var(--text-muted, #666)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {t.symbol}
                </span>
                <span style={{ fontSize: 13, fontWeight: 900, color, fontFamily: 'monospace', flexShrink: 0, marginLeft: 8 }}>
                  {t.profit >= 0 ? '+' : ''}{t.profit.toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
