'use client';

// Shared user preferences. localStorage-backed, with a tiny pub-sub so multiple
// components calling usePreferences() stay in sync without prop-drilling or a
// dedicated provider.

import { useEffect, useState } from 'react';

const STORAGE_KEY = 'bm25-prefs-v1';

export type DashboardTab = 'signals' | 'multipliers' | 'accumulators' | 'copy' | 'profitability' | 'evenodd' | 'smartanalyzer';
export type PlanMode = 'manual' | 'planA' | 'planB';

export interface Preferences {
  minConfidence: number;            // 0-1, signal feed gate
  selectedStrategies: string[];     // MATCHES / DIFFERS / OVER / UNDER toggles
  defaultStake: number;             // pre-fills BotControls + manual trades
  defaultPlanMode: PlanMode;        // pre-selected mode in BotControls
  defaultMinScore: number;          // 0-1, bot's min signal score
  lastTab: DashboardTab;            // active tab in CenterPanel

  // Notification settings — used by the SignalAlertsRunner to decide what
  // and how to alert. Threshold compares against the signal's CALIBRATED
  // win rate when calibration data exists, else raw confidence.
  notifySoundEnabled: boolean;
  notifyDesktopEnabled: boolean;
  notifyMinWinRate: number;         // 0-1, alert threshold
  notifyDigits: boolean;            // per-product toggles
  notifyMultipliers: boolean;
  notifyAccumulators: boolean;
}

export const DEFAULT_PREFS: Preferences = {
  minConfidence: 0.65,
  selectedStrategies: ['MATCHES', 'DIFFERS', 'OVER', 'UNDER'],
  defaultStake: 1,
  defaultPlanMode: 'manual',
  defaultMinScore: 0.70,
  lastTab: 'signals',
  notifySoundEnabled: false,
  notifyDesktopEnabled: false,
  notifyMinWinRate: 0.75,
  notifyDigits: true,
  notifyMultipliers: true,
  notifyAccumulators: true,
};

const listeners = new Set<() => void>();

function load(): Preferences {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PREFS;
  }
}

function save(p: Preferences) {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(p)); } catch { /* quota / private mode */ }
}

export function usePreferences(): {
  prefs: Preferences;
  setPref: <K extends keyof Preferences>(key: K, value: Preferences[K]) => void;
  setMany: (patch: Partial<Preferences>) => void;
} {
  const [prefs, setPrefs] = useState<Preferences>(DEFAULT_PREFS);

  useEffect(() => {
    setPrefs(load());
    const cb = () => setPrefs(load());
    listeners.add(cb);
    return () => { listeners.delete(cb); };
  }, []);

  const setPref = <K extends keyof Preferences>(key: K, value: Preferences[K]) => {
    const cur = load();
    const next = { ...cur, [key]: value };
    save(next);
    listeners.forEach(l => l());
  };

  const setMany = (patch: Partial<Preferences>) => {
    const cur = load();
    const next = { ...cur, ...patch };
    save(next);
    listeners.forEach(l => l());
  };

  return { prefs, setPref, setMany };
}

// Imperative read for non-React contexts (e.g. command-palette commands).
export function readPrefs(): Preferences {
  return load();
}
