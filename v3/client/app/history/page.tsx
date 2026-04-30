'use client';

export default function HistoryPage() {
  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-6 py-10">
        <div className="mb-8">
          <h1 className="mb-1 text-2xl font-bold text-white">Trade History</h1>
          <p className="text-sm text-white/40">Log of all signals taken and their outcomes.</p>
        </div>

        {/* Summary stats (placeholder) */}
        <div className="mb-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            { label: 'Total trades', value: '—' },
            { label: 'Win rate', value: '—' },
            { label: 'Avg confidence', value: '—' },
            { label: 'Net P/L', value: '—' },
          ].map((s) => (
            <div key={s.label} className="glass p-4 text-center">
              <p className="text-2xl font-mono font-bold text-white/20">{s.value}</p>
              <p className="mt-1 text-xs text-white/30">{s.label}</p>
            </div>
          ))}
        </div>

        {/* Empty state */}
        <div className="glass p-10 text-center">
          <div className="mb-3 text-4xl opacity-20">📋</div>
          <h3 className="mb-1 text-base font-semibold text-white/40">No trades recorded yet</h3>
          <p className="text-sm text-white/25">
            Trade history tracking will be recorded here once auto-trading is enabled. Manual trade
            logging is coming in the next update.
          </p>
        </div>
      </div>
    </div>
  );
}
