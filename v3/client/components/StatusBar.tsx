'use client';

import { useScanner } from '@/lib/scannerContext';

export default function StatusBar() {
  const { serverConnected, derivConnected, watchedSymbols, tickCounts, signals } = useScanner();

  const totalTicks = [...tickCounts.values()].reduce((a, b) => a + b, 0);
  const activeSignals = signals.size;

  return (
    <div className="border-t border-white/[0.06] bg-[#060810]/60 px-4 py-2">
      <div className="mx-auto flex max-w-screen-2xl items-center justify-between text-xs text-white/30">
        <div className="flex items-center gap-4">
          <span className={`flex items-center gap-1.5 ${serverConnected ? 'text-green-400/60' : 'text-red-400/60'}`}>
            <span className="dot-live h-1.5 w-1.5 rounded-full bg-current" />
            {serverConnected ? 'Server connected' : 'Server offline'}
          </span>
          <span className={derivConnected ? 'text-green-400/60' : 'text-white/30'}>
            Deriv {derivConnected ? 'authorized' : 'not connected'}
          </span>
        </div>
        <div className="flex items-center gap-4">
          {watchedSymbols.size > 0 && (
            <>
              <span>Watching: {watchedSymbols.size} instrument{watchedSymbols.size !== 1 ? 's' : ''}</span>
              <span>{totalTicks.toLocaleString()} ticks analyzed</span>
              <span>{activeSignals} active signal{activeSignals !== 1 ? 's' : ''}</span>
            </>
          )}
          <span>BossMillan25 v3</span>
        </div>
      </div>
    </div>
  );
}
