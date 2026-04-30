'use client';

import { useScanner } from '@/lib/scannerContext';
import { INSTRUMENTS } from '@/lib/instruments';

export default function AutoTradingPage() {
  const { watchedSymbols } = useScanner();
  const watched = INSTRUMENTS.filter((i) => watchedSymbols.has(i.id));

  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl px-6 py-10">
        <div className="mb-8 flex items-start justify-between">
          <div>
            <h1 className="mb-1 text-2xl font-bold text-white">Auto-Trading</h1>
            <p className="text-sm text-white/40">Configure per-instrument trading mode and risk limits.</p>
          </div>
          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs text-amber-400">
            Coming next — currently Manual only
          </span>
        </div>

        {/* Risk guardrails preview */}
        <div className="glass mb-6 p-5">
          <p className="mb-4 font-semibold text-white">Global Risk Guardrails</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              { label: 'Base stake per trade', value: '$1.00', note: 'Set before enabling auto' },
              { label: 'Max trades per day', value: '20', note: 'Resets at midnight UTC' },
              { label: 'Max consecutive losses', value: '3', note: 'Auto-pauses on breach' },
              { label: 'Daily loss cap', value: '$10.00', note: 'Auto-pauses on breach' },
            ].map((g) => (
              <div key={g.label} className="rounded-xl border border-white/[0.06] bg-white/[0.03] p-4 opacity-50">
                <p className="text-xs text-white/40">{g.note}</p>
                <p className="mt-1 text-sm font-semibold text-white/60">{g.label}</p>
                <p className="mt-0.5 font-mono text-white">{g.value}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Per-instrument config */}
        <div className="space-y-3">
          <p className="text-sm font-semibold text-white/40 uppercase tracking-widest">Watched instruments</p>
          {watched.length === 0 ? (
            <div className="glass p-6 text-center text-sm text-white/30">
              No instruments selected. Add them from the Dashboard sidebar.
            </div>
          ) : (
            watched.map((instr) => (
              <div key={instr.id} className="glass flex items-center justify-between p-4">
                <div>
                  <p className="font-semibold text-white">{instr.name}</p>
                  <p className="text-xs text-white/40">{instr.id}</p>
                </div>
                <div className="flex items-center gap-3">
                  {/* Mode selector — disabled until auto-trading is built */}
                  {(['Manual', 'One-click', 'Auto'] as const).map((mode) => (
                    <button
                      key={mode}
                      disabled={mode !== 'Manual'}
                      className={`rounded-lg px-3 py-1.5 text-xs transition-colors
                        ${mode === 'Manual'
                          ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30'
                          : 'border border-white/5 text-white/20 cursor-not-allowed'}
                      `}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
