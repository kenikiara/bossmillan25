'use client';

import { useEffect, useRef } from 'react';
import { useScanner } from '@/lib/scannerContext';
import { usePreferences } from '@/lib/preferences';
import { playSignalTone, showDesktopNotification, tierFromConfidence } from '@/lib/notifications';
import { getInstrument } from '@/lib/instruments';

// Mounts globally and watches signal Maps for new entries that clear the user's
// notification thresholds. Renders nothing — pure side-effect component.
//
// Anti-spam discipline:
// - Cache emitted signal IDs so we never alert twice for the same ID
// - The cache is bounded (LRU-ish: drop oldest 20% when over 200 entries)
// - First render snapshots the existing signals as "already seen" — we don't
//   blast notifications for everything that was already on screen at mount.

const CACHE_MAX = 200;

export default function SignalAlertsRunner() {
  const { signals, lhfSignals, multiplierSignals, accumulatorSignals } = useScanner();
  const { prefs } = usePreferences();

  // Persistent across renders: signal IDs we've already alerted on.
  const seenRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);

  useEffect(() => {
    // First render: mark everything currently on screen as seen so we don't
    // blast notifications at app startup. Only NEW signals after this point fire.
    if (!initializedRef.current) {
      const seen = seenRef.current;
      for (const id of signals.keys())            seen.add(id);
      for (const id of lhfSignals.keys())         seen.add(id);
      for (const id of multiplierSignals.keys())  seen.add(id);
      for (const id of accumulatorSignals.keys()) seen.add(id);
      initializedRef.current = true;
      return;
    }

    if (!prefs.notifySoundEnabled && !prefs.notifyDesktopEnabled) return;

    const seen = seenRef.current;
    const candidates: Array<{
      id: string;
      product: 'DIGIT' | 'MULTIPLIER' | 'ACCUMULATOR';
      label: string;
      symbol: string;
      winRate: number;
      navigateTo: string;
    }> = [];

    if (prefs.notifyDigits) {
      for (const sig of signals.values()) {
        if (seen.has(sig.id)) continue;
        const wr = (sig as { calibratedWinRate?: number }).calibratedWinRate ?? sig.confidence;
        candidates.push({
          id: sig.id, product: 'DIGIT',
          label: sig.strategy + (sig.digit != null ? ` ${sig.digit}` : ''),
          symbol: sig.symbol, winRate: wr,
          navigateTo: 'signals',
        });
      }
      for (const sig of lhfSignals.values()) {
        if (seen.has(sig.id)) continue;
        const wr = (sig as { calibratedWinRate?: number }).calibratedWinRate ?? sig.score;
        candidates.push({
          id: sig.id, product: 'DIGIT',
          label: sig.strategy + (sig.digit != null ? ` ${sig.digit}` : ''),
          symbol: sig.symbol, winRate: wr,
          navigateTo: 'signals',
        });
      }
    }
    if (prefs.notifyMultipliers) {
      for (const sig of multiplierSignals.values()) {
        if (seen.has(sig.id)) continue;
        const wr = sig.calibratedWinRate ?? sig.confidence;
        candidates.push({
          id: sig.id, product: 'MULTIPLIER',
          label: sig.strategy,
          symbol: sig.symbol, winRate: wr,
          navigateTo: 'multipliers',
        });
      }
    }
    if (prefs.notifyAccumulators) {
      for (const sig of accumulatorSignals.values()) {
        if (seen.has(sig.id)) continue;
        const wr = sig.calibratedWinRate ?? sig.confidence;
        candidates.push({
          id: sig.id, product: 'ACCUMULATOR',
          label: `ACCU ${(sig.suggestedGrowthRate * 100).toFixed(0)}%`,
          symbol: sig.symbol, winRate: wr,
          navigateTo: 'accumulators',
        });
      }
    }

    for (const c of candidates) {
      seen.add(c.id);
      if (c.winRate < prefs.notifyMinWinRate) continue;

      // Audio
      if (prefs.notifySoundEnabled) {
        playSignalTone(tierFromConfidence(c.winRate));
      }

      // Desktop
      if (prefs.notifyDesktopEnabled) {
        const inst = getInstrument(c.symbol);
        const wrPct = Math.round(c.winRate * 100);
        showDesktopNotification({
          title: `${c.label} on ${inst?.shortName || c.symbol}`,
          body: `${wrPct}% calibrated win rate · ${c.product.toLowerCase()}`,
          tag: `bm25-${c.product}-${c.symbol}`,
          onClick: () => {
            window.dispatchEvent(new CustomEvent('bm25:setTab', { detail: c.navigateTo }));
            if (window.location.pathname !== '/dashboard') window.location.href = '/dashboard';
          },
        });
      }
    }

    // LRU-ish cache trim
    if (seen.size > CACHE_MAX) {
      const drop = Math.floor(CACHE_MAX * 0.2);
      const it = seen.values();
      for (let i = 0; i < drop; i++) {
        const v = it.next().value;
        if (v) seen.delete(v);
      }
    }
  }, [signals, lhfSignals, multiplierSignals, accumulatorSignals, prefs]);

  return null;
}
