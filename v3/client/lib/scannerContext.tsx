'use client';

import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { socket } from './socket';
import { readPrefs, usePreferences } from './preferences';
import type {
  Signal, LHFSignal, DerivAccount, TickEvent, ScannerFilters,
  BotConfig, BotStatus, BotEvent, TradeRecord, ManualTradeResult,
  MultiplierSignal, MultiplierContractUpdate,
  AccumulatorSignal, AccumulatorContractUpdate,
  EvenOddStat, EOBotEvent, EOBotSession,
} from './types';

const SERVER = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3001';
const SIGNAL_LOCK_MS = 15_000;
const MAX_TRADE_HISTORY = 200;

export interface ScannerContextValue {
  serverConnected: boolean;
  derivConnected: boolean;
  account: DerivAccount | null;
  currentTrade: BotTrade | null;
  connectDeriv: (token: string) => Promise<void>;
  disconnectDeriv: () => Promise<void>;
  watchedSymbols: Set<string>;
  watchSymbol: (id: string) => Promise<void>;
  unwatchSymbol: (id: string) => Promise<void>;
  signals: Map<string, Signal>;
  lhfSignals: Map<string, LHFSignal>;
  tickCounts: Map<string, number>;
  lastDigits: Map<string, number>;
  lastQuotes: Map<string, number>;
  recentDigits: Map<string, number[]>;
  filters: ScannerFilters;
  setFilters: (f: Partial<ScannerFilters>) => void;
  botStatus: BotStatus | null;
  startBot: (config: BotConfig) => Promise<void>;
  stopBot: () => Promise<void>;
  tradeHistory: TradeRecord[];
  manualTrade: (params: { symbol: string; strategy: string; digit?: number; barrier?: number; stake: number; duration?: number }) => Promise<{ ok: boolean; contractId?: string; error?: string }>;
  multiplierSignals: Map<string, MultiplierSignal>;
  multiplierContracts: Map<string, MultiplierContractUpdate & { signal?: MultiplierSignal; openedAt: number; stake?: number; multiplier?: number; direction?: 'UP' | 'DOWN' }>;
  placeMultiplier: (params: { symbol: string; direction: 'UP' | 'DOWN'; stake: number; multiplier: number; stopLossPrice?: number; takeProfitPrice?: number; signal?: MultiplierSignal }) => Promise<{ ok: boolean; contractId?: string; error?: string }>;
  updateMultiplier: (params: { contractId: string | number; stopLossUsd?: number; takeProfitUsd?: number }) => Promise<{ ok: boolean; error?: string }>;
  accumulatorSignals: Map<string, AccumulatorSignal>;
  accumulatorContracts: Map<string, AccumulatorContractUpdate & { signal?: AccumulatorSignal; openedAt: number }>;
  placeAccumulator: (params: { symbol: string; stake: number; growthRate: number; takeProfit?: number; signal?: AccumulatorSignal }) => Promise<{ ok: boolean; contractId?: string; error?: string }>;
  evenOddStats: Map<string, EvenOddStat>;
  eoBotStatus: { running: boolean; session: EOBotSession } | null;
  startEOBot: (stake: number) => Promise<void>;
  stopEOBot: () => Promise<void>;
}

const Ctx = createContext<ScannerContextValue | null>(null);

export function ScannerProvider({ children }: { children: React.ReactNode }) {
  const [serverConnected, setServerConnected] = useState(false);
  const [derivConnected, setDerivConnected] = useState(false);
  const [account, setAccount] = useState<DerivAccount | null>(null);
  const [watchedSymbols, setWatchedSymbols] = useState<Set<string>>(new Set());
  const [signals, setSignals] = useState<Map<string, Signal>>(new Map());
  const [lhfSignals, setLhfSignals] = useState<Map<string, LHFSignal>>(new Map());
  const [tickCounts, setTickCounts] = useState<Map<string, number>>(new Map());
  const [lastDigits, setLastDigits] = useState<Map<string, number>>(new Map());
  const [lastQuotes, setLastQuotes] = useState<Map<string, number>>(new Map());
  const [recentDigits, setRecentDigits] = useState<Map<string, number[]>>(new Map());
  // Seed filter defaults from persisted preferences. Reads synchronously on
  // mount via readPrefs() so the very first render already reflects user prefs.
  const [filters, setFiltersState] = useState<ScannerFilters>(() => {
    const p = readPrefs();
    return {
      minConfidence: p.minConfidence,
      strategies: new Set(p.selectedStrategies as ScannerFilters['strategies'] extends Set<infer S> ? S[] : never),
    };
  });
  const { setPref } = usePreferences();
  const [botStatus, setBotStatus] = useState<BotStatus | null>(null);
  const [tradeHistory, setTradeHistory] = useState<TradeRecord[]>([]);
  const [multiplierSignals, setMultiplierSignals] = useState<Map<string, MultiplierSignal>>(new Map());
  const [multiplierContracts, setMultiplierContracts] = useState<Map<string, MultiplierContractUpdate & { signal?: MultiplierSignal; openedAt: number; stake?: number; multiplier?: number; direction?: 'UP' | 'DOWN' }>>(new Map());
  const [accumulatorSignals, setAccumulatorSignals] = useState<Map<string, AccumulatorSignal>>(new Map());
  const [accumulatorContracts, setAccumulatorContracts] = useState<Map<string, AccumulatorContractUpdate & { signal?: AccumulatorSignal; openedAt: number }>>(new Map());
  const [evenOddStats, setEvenOddStats] = useState<Map<string, EvenOddStat>>(new Map());
  const [eoBotStatus, setEoBotStatus] = useState<{ running: boolean; session: EOBotSession } | null>(null);
  const [currentTrade, setCurrentTrade] = useState<BotTrade | null>(null);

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

    socket.on('tick', ({ symbol, tick, signals: incoming, outcomes, lhf, tickCount, evenOddStats: eoStats }: TickEvent & { evenOddStats?: EvenOddStat }) => {
      const now = Date.now();

      if (eoStats) setEvenOddStats(p => new Map(p).set(symbol, eoStats));
      setLastDigits(p => new Map(p).set(symbol, tick.digit));
      setLastQuotes(p => new Map(p).set(symbol, tick.quote));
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

    socket.on('balanceUpdate', ({ balance, loginid }: { balance: number; loginid: string }) => {
      setAccount(prev => prev && prev.loginid === loginid ? { ...prev, balance } : prev);
    });

    socket.on('botEvent', (event: BotEvent) => {
      setBotStatus(prev => ({
        running: event.type !== 'stopped' && event.type !== 'error',
        mode: event.mode ?? prev?.mode ?? 'manual',
        config: prev?.config ?? {
          mode: 'manual', stake: 1, maxRuns: 10, stopLoss: 0, takeProfit: 0,
          minScore: 0.7, consecutiveLossLimit: 3, strategies: ['MATCHES', 'DIFFERS', 'OVER', 'UNDER'],
        },
        session: event.session,
      }));

      if (event.type === 'trade_placed' && event.trade) {
        setCurrentTrade(event.trade);
      } else if (event.type === 'trade_result' || event.type === 'stopped' || event.type === 'error') {
        setCurrentTrade(null);
      }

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

    socket.on('eoBotEvent', (event: EOBotEvent) => {
      setEoBotStatus({ running: event.running, session: event.session });
      if (event.type === 'trade_result' && event.trade && event.trade.status !== 'pending') {
        addTradeRecord({
          id: event.trade.id,
          symbol: event.trade.symbol,
          strategy: event.trade.strategy,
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

    socket.on('multiplierSignal', (sig: MultiplierSignal) => {
      setMultiplierSignals(prev => {
        const next = new Map(prev);
        next.set(sig.id, sig);
        return next;
      });
    });

    socket.on('multiplierContractUpdate', (update: MultiplierContractUpdate) => {
      setMultiplierContracts(prev => {
        const key = String(update.contractId);
        const next = new Map(prev);
        const existing = next.get(key);
        next.set(key, {
          ...(existing || { openedAt: Date.now() }),
          ...update,
        });
        // If the contract just settled, drop it from the active list after a short grace
        if (update.isSold) {
          setTimeout(() => {
            setMultiplierContracts(p => {
              const m = new Map(p);
              m.delete(key);
              return m;
            });
          }, 5_000);
        }
        return next;
      });
    });

    socket.on('accumulatorSignal', (sig: AccumulatorSignal) => {
      setAccumulatorSignals(prev => {
        const next = new Map(prev);
        next.set(sig.id, sig);
        return next;
      });
    });

    socket.on('accumulatorContractUpdate', (update: AccumulatorContractUpdate) => {
      setAccumulatorContracts(prev => {
        const key = String(update.contractId);
        const next = new Map(prev);
        const existing = next.get(key);
        next.set(key, {
          ...(existing || { openedAt: Date.now() }),
          ...update,
        });
        if (update.isSold) {
          setTimeout(() => {
            setAccumulatorContracts(p => {
              const m = new Map(p);
              m.delete(key);
              return m;
            });
          }, 5_000);
        }
        return next;
      });
    });

    return () => {
      socket.off('connect');
      socket.off('disconnect');
      socket.off('derivStatus');
      socket.off('watchState');
      socket.off('tick');
      socket.off('balanceUpdate');
      socket.off('botEvent');
      socket.off('eoBotEvent');
      socket.off('manualTradeResult');
      socket.off('multiplierSignal');
      socket.off('multiplierContractUpdate');
      socket.off('accumulatorSignal');
      socket.off('accumulatorContractUpdate');
      socket.disconnect();
    };
  }, [addTradeRecord]);

  // Expire stale multiplier + accumulator signals (keep them visible 3 minutes)
  useEffect(() => {
    const t = setInterval(() => {
      const now = Date.now();
      const sweep = <T extends { timestamp: number }>(m: Map<string, T>) => {
        const next = new Map(m);
        let changed = false;
        for (const [id, sig] of next) {
          if (now - sig.timestamp > 3 * 60_000) { next.delete(id); changed = true; }
        }
        return changed ? next : m;
      };
      setMultiplierSignals(prev => sweep(prev));
      setAccumulatorSignals(prev => sweep(prev));
    }, 10_000);
    return () => clearInterval(t);
  }, []);

  const connectDeriv = useCallback(async (token: string) => {
    const res = await fetch(`${SERVER}/api/connect`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Connection failed');
    setDerivConnected(true);
    setAccount(data.account);
    // Token is held server-side in memory only — not persisted in localStorage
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
    setFiltersState(prev => {
      const next = { ...prev, ...partial };
      // Persist filter changes so they survive across sessions
      if (partial.minConfidence != null) setPref('minConfidence', next.minConfidence);
      if (partial.strategies)            setPref('selectedStrategies', [...next.strategies]);
      return next;
    });
  }, [setPref]);

  const startBot = useCallback(async (config: BotConfig) => {
    const res = await fetch(`${SERVER}/api/bot/start`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to start bot');
    setBotStatus({
      running: true, mode: config.mode, config,
      session: data.status?.session ?? { runs: 0, wins: 0, losses: 0, pnl: 0, consecutiveLosses: 0, winRate: 0 },
    });
  }, []);

  const stopBot = useCallback(async () => {
    await fetch(`${SERVER}/api/bot/stop`, { method: 'POST' });
    setBotStatus(prev => prev ? { ...prev, running: false } : null);
  }, []);

  const startEOBot = useCallback(async (stake: number) => {
    const res = await fetch(`${SERVER}/api/eo-bot/start`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stake }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to start EO bot');
    setEoBotStatus({ running: true, session: data.status?.session ?? { trades: 0, wins: 0, losses: 0, pnl: 0, consecutiveLosses: 0 } });
  }, []);

  const stopEOBot = useCallback(async () => {
    await fetch(`${SERVER}/api/eo-bot/stop`, { method: 'POST' });
    setEoBotStatus(prev => prev ? { ...prev, running: false } : null);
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

  const updateMultiplier = useCallback(async (
    params: { contractId: string | number; stopLossUsd?: number; takeProfitUsd?: number },
  ) => {
    try {
      const res = await fetch(`${SERVER}/api/multiplier/update`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await res.json();
      return { ok: !!data.ok, error: data.error };
    } catch {
      return { ok: false, error: 'Network error' };
    }
  }, []);

  const placeAccumulator = useCallback(async (
    params: { symbol: string; stake: number; growthRate: number; takeProfit?: number; signal?: AccumulatorSignal },
  ) => {
    try {
      const res = await fetch(`${SERVER}/api/place-accumulator`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: params.symbol,
          stake: params.stake,
          growthRate: params.growthRate,
          takeProfit: params.takeProfit,
        }),
      });
      const data = await res.json();
      if (data.ok && data.contractId) {
        setAccumulatorContracts(prev => {
          const next = new Map(prev);
          next.set(String(data.contractId), {
            contractId: data.contractId,
            openedAt: Date.now(),
            signal: params.signal,
            profit: 0,
          });
          return next;
        });
      }
      return data;
    } catch {
      return { ok: false, error: 'Network error' };
    }
  }, []);

  const placeMultiplier = useCallback(async (
    params: { symbol: string; direction: 'UP' | 'DOWN'; stake: number; multiplier: number; stopLossPrice?: number; takeProfitPrice?: number; signal?: MultiplierSignal },
  ) => {
    try {
      const res = await fetch(`${SERVER}/api/place-multiplier`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: params.symbol,
          direction: params.direction,
          stake: params.stake,
          multiplier: params.multiplier,
          stopLossPrice: params.stopLossPrice,
          takeProfitPrice: params.takeProfitPrice,
        }),
      });
      const data = await res.json();
      // Seed the active-contracts map so the UI reflects the open position immediately
      if (data.ok && data.contractId) {
        setMultiplierContracts(prev => {
          const next = new Map(prev);
          next.set(String(data.contractId), {
            contractId: data.contractId,
            openedAt: Date.now(),
            signal: params.signal,
            profit: 0,
            stake: params.stake,
            multiplier: params.multiplier,
            direction: params.direction,
          });
          return next;
        });
      }
      return data;
    } catch {
      return { ok: false, error: 'Network error' };
    }
  }, []);

  // No localStorage restore — derivStatus socket event from the server
  // carries the current authorization state on every (re)connect.

  return (
    <Ctx.Provider value={{
      serverConnected, derivConnected, account, currentTrade,
      connectDeriv, disconnectDeriv,
      watchedSymbols, watchSymbol, unwatchSymbol,
      signals, lhfSignals, tickCounts, lastDigits, lastQuotes, recentDigits,
      filters, setFilters,
      botStatus, startBot, stopBot,
      tradeHistory, manualTrade,
      multiplierSignals, multiplierContracts, placeMultiplier, updateMultiplier,
      accumulatorSignals, accumulatorContracts, placeAccumulator,
      evenOddStats, eoBotStatus, startEOBot, stopEOBot,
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
