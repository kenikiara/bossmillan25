'use client';

import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { socket } from './socket';
import type {
  Signal, LHFSignal, DerivAccount, TickEvent, ScannerFilters,
  BotConfig, BotStatus, BotEvent, TradeRecord, ManualTradeResult,
} from './types';

const SERVER = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3001';
const SIGNAL_LOCK_MS = 15_000;
const MAX_TRADE_HISTORY = 200;

interface ScannerCtx {
  serverConnected: boolean;
  derivConnected: boolean;
  account: DerivAccount | null;
  connectDeriv: (token: string) => Promise<void>;
  disconnectDeriv: () => Promise<void>;
  watchedSymbols: Set<string>;
  watchSymbol: (id: string) => Promise<void>;
  unwatchSymbol: (id: string) => Promise<void>;
  signals: Map<string, Signal>;
  lhfSignals: Map<string, LHFSignal>;
  tickCounts: Map<string, number>;
  lastDigits: Map<string, number>;
  recentDigits: Map<string, number[]>;
  filters: ScannerFilters;
  setFilters: (f: Partial<ScannerFilters>) => void;
  botStatus: BotStatus | null;
  startBot: (config: BotConfig) => Promise<void>;
  stopBot: () => Promise<void>;
  tradeHistory: TradeRecord[];
  manualTrade: (params: { symbol: string; strategy: string; digit?: number; barrier?: number; stake: number; duration?: number }) => Promise<{ ok: boolean; contractId?: string; error?: string }>;
}

const Ctx = createContext<ScannerCtx | null>(null);

export function ScannerProvider({ children }: { children: React.ReactNode }) {
  const [serverConnected, setServerConnected] = useState(false);
  const [derivConnected, setDerivConnected] = useState(false);
  const [account, setAccount] = useState<DerivAccount | null>(null);
  const [watchedSymbols, setWatchedSymbols] = useState<Set<string>>(new Set());
  const [signals, setSignals] = useState<Map<string, Signal>>(new Map());
  const [lhfSignals, setLhfSignals] = useState<Map<string, LHFSignal>>(new Map());
  const [tickCounts, setTickCounts] = useState<Map<string, number>>(new Map());
  const [lastDigits, setLastDigits] = useState<Map<string, number>>(new Map());
  const [recentDigits, setRecentDigits] = useState<Map<string, number[]>>(new Map());
  const [filters, setFiltersState] = useState<ScannerFilters>({
    minConfidence: 0.65,
    strategies: new Set(['MATCHES', 'DIFFERS', 'OVER', 'UNDER']),
  });
  const [botStatus, setBotStatus] = useState<BotStatus | null>(null);
  const [tradeHistory, setTradeHistory] = useState<TradeRecord[]>([]);

  const addTradeRecord = useCallback((record: TradeRecord) => {
    setTradeHistory(prev => [record, ...prev].slice(0, MAX_TRADE_HISTORY));
  }, []);

  // Expire stale signals
  useEffect(() => {
    const t = setInterval(() => {
      const now = Date.now();
      setSignals(prev => {
        const next = new Map(prev);
        let changed = false;
        for (const [id, sig] of next) {
          if (now - sig.timestamp > 60_000 && (!sig.lockedUntil || now > sig.lockedUntil)) {
            next.delete(id); changed = true;
          }
        }
        return changed ? next : prev;
      });
      setLhfSignals(prev => {
        const next = new Map(prev);
        let changed = false;
        for (const [id, sig] of next) {
          if (!sig.outcome && now - sig.timestamp > 90_000) {
            next.delete(id); changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 5_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    socket.connect();
    socket.on('connect',    () => setServerConnected(true));
    socket.on('disconnect', () => setServerConnected(false));

    socket.on('derivStatus', ({ authorized, account: acc }: { authorized: boolean; account: DerivAccount | null }) => {
      setDerivConnected(authorized);
      setAccount(acc);
    });

    socket.on('watchState', ({ watchedSymbols: syms }: { watchedSymbols: string[] }) => {
      setWatchedSymbols(new Set(syms));
    });

    socket.on('tick', ({ symbol, tick, signals: incoming, outcomes, lhf, tickCount }: TickEvent) => {
      const now = Date.now();

      setLastDigits(p => new Map(p).set(symbol, tick.digit));
      setTickCounts(p => new Map(p).set(symbol, tickCount));
      setRecentDigits(p => {
        const arr = [...(p.get(symbol) ?? []), tick.digit].slice(-30);
        return new Map(p).set(symbol, arr);
      });

      if (outcomes.length > 0) {
        const patchOutcomes = (prev: Map<string, any>) => {
          const next = new Map(prev);
          for (const o of outcomes) {
            const sig = next.get(o.signalId);
            if (sig) next.set(o.signalId, { ...sig, outcome: { won: o.won, actualDigit: o.actualDigit, resolvedAt: now } });
          }
          return next;
        };
        setSignals(patchOutcomes);
        setLhfSignals(patchOutcomes);
      }

      if (incoming.length > 0) {
        setSignals(prev => {
          const next = new Map(prev);
          for (const sig of incoming) {
            const existing = next.get(sig.id);
            if (existing?.lockedUntil && now < existing.lockedUntil) {
              if (sig.confidence > existing.confidence + 0.05) next.set(sig.id, { ...sig, lockedUntil: now + SIGNAL_LOCK_MS });
            } else {
              next.set(sig.id, { ...sig, lockedUntil: now + SIGNAL_LOCK_MS });
            }
          }
          return next;
        });
      }

      if (lhf && lhf.length > 0) {
        setLhfSignals(prev => {
          const next = new Map(prev);
          let changed = false;
          for (const sig of lhf) {
            const existing = next.get(sig.id);
            if (existing && existing.timestamp && now - existing.timestamp < 30_000) continue;
            next.set(sig.id, { ...sig, timestamp: sig.timestamp ?? now });
            changed = true;
          }
          return changed ? next : prev;
        });
      }
    });

    socket.on('botEvent', (event: BotEvent) => {
      setBotStatus(prev => ({
        running: event.type !== 'stopped' && event.type !== 'error',
        config: prev?.config ?? {
          stake: 1, maxRuns: 10, stopLoss: 0, takeProfit: 0,
          minScore: 0.7, consecutiveLossLimit: 3, strategies: ['MATCHES', 'DIFFERS', 'OVER', 'UNDER'],
        },
        session: event.session,
      }));

      if (event.type === 'trade_result' && event.trade && event.trade.status !== 'pending') {
        addTradeRecord({
          id: event.trade.id,
          symbol: event.trade.symbol,
          strategy: event.trade.strategy,
          digit: event.trade.digit,
          barrier: event.trade.barrier,
          stake: event.trade.stake,
          won: event.trade.status === 'won',
          profit: event.trade.profit ?? 0,
          timestamp: event.trade.timestamp,
          source: 'bot',
        });
      }
    });

    socket.on('manualTradeResult', (result: ManualTradeResult) => {
      addTradeRecord({
        id: result.tradeId,
        symbol: result.symbol,
        strategy: result.strategy,
        digit: result.digit,
        barrier: result.barrier,
        stake: result.stake,
        won: result.won,
        profit: result.profit,
        timestamp: result.timestamp,
        source: 'manual',
      });
    });

    return () => {
      socket.off('connect');
      socket.off('disconnect');
      socket.off('derivStatus');
      socket.off('watchState');
      socket.off('tick');
      socket.off('botEvent');
      socket.off('manualTradeResult');
      socket.disconnect();
    };
  }, [addTradeRecord]);

  const connectDeriv = useCallback(async (token: string) => {
    const res = await fetch(`${SERVER}/api/connect`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Connection failed');
    setDerivConnected(true);
    setAccount(data.account);
    localStorage.setItem('deriv_token', token);
  }, []);

  const disconnectDeriv = useCallback(async () => {
    await fetch(`${SERVER}/api/disconnect`, { method: 'POST' });
    setDerivConnected(false);
    setAccount(null);
    setWatchedSymbols(new Set());
    setSignals(new Map());
    setLhfSignals(new Map());
    setRecentDigits(new Map());
    setTickCounts(new Map());
    setBotStatus(null);
    localStorage.removeItem('deriv_token');
  }, []);

  const watchSymbol = useCallback(async (id: string) => {
    const res = await fetch(`${SERVER}/api/watch`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symbol: id }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    setWatchedSymbols(new Set(data.watchedSymbols));
  }, []);

  const unwatchSymbol = useCallback(async (id: string) => {
    const res = await fetch(`${SERVER}/api/watch`, {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symbol: id }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    setWatchedSymbols(new Set(data.watchedSymbols));
    setSignals(prev => { const n = new Map(prev); for (const k of n.keys()) if (k.startsWith(`${id}-`)) n.delete(k); return n; });
    setLhfSignals(prev => { const n = new Map(prev); for (const k of n.keys()) if (k.startsWith(`${id}-`)) n.delete(k); return n; });
    setRecentDigits(p => { const n = new Map(p); n.delete(id); return n; });
    setTickCounts(p => { const n = new Map(p); n.delete(id); return n; });
  }, []);

  const setFilters = useCallback((partial: Partial<ScannerFilters>) => {
    setFiltersState(prev => ({ ...prev, ...partial }));
  }, []);

  const startBot = useCallback(async (config: BotConfig) => {
    const res = await fetch(`${SERVER}/api/bot/start`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to start bot');
    setBotStatus({
      running: true, config,
      session: data.status?.session ?? { runs: 0, wins: 0, losses: 0, pnl: 0, consecutiveLosses: 0, winRate: 0 },
    });
  }, []);

  const stopBot = useCallback(async () => {
    await fetch(`${SERVER}/api/bot/stop`, { method: 'POST' });
    setBotStatus(prev => prev ? { ...prev, running: false } : null);
  }, []);

  const manualTrade = useCallback(async (params: { symbol: string; strategy: string; digit?: number; barrier?: number; stake: number; duration?: number }) => {
    try {
      const res = await fetch(`${SERVER}/api/manual-trade`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await res.json();
      return data;
    } catch (err) {
      return { ok: false, error: 'Network error' };
    }
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem('deriv_token');
    if (saved && serverConnected && !derivConnected) {
      connectDeriv(saved).catch(() => localStorage.removeItem('deriv_token'));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverConnected]);

  // Restore AI key on mount
  useEffect(() => {
    const key = localStorage.getItem('bm25-ai-key');
    if (key && serverConnected) {
      fetch(`${SERVER}/api/ai-key`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key }),
      }).catch(() => {});
    }
  }, [serverConnected]);

  return (
    <Ctx.Provider value={{
      serverConnected, derivConnected, account,
      connectDeriv, disconnectDeriv,
      watchedSymbols, watchSymbol, unwatchSymbol,
      signals, lhfSignals, tickCounts, lastDigits, recentDigits,
      filters, setFilters,
      botStatus, startBot, stopBot,
      tradeHistory, manualTrade,
    }}>
      {children}
    </Ctx.Provider>
  );
}

export function useScanner() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useScanner must be used inside ScannerProvider');
  return ctx;
}
