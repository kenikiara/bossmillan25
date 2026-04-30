import Link from 'next/link';

const FEATURES = [
  {
    title: 'Live Tick Scanner',
    desc: 'Streams real Deriv tick data for all major synthetic indices — Volatility, Crash/Boom, Jump, and Step.',
  },
  {
    title: 'Confidence Engine',
    desc: 'Combines streak pressure, transition probability, frequency deviation, and pattern detection into a single 0–100% score.',
  },
  {
    title: 'Matches, Differs, Over/Under',
    desc: 'Signals cover all four Deriv digit strategies with entry digit, recommended ticks, and full reasoning breakdown.',
  },
  {
    title: 'Manual Trading Helper',
    desc: 'Each signal card shows exactly what to enter on Deriv — contract type, digit/barrier, duration, and optimal timing.',
  },
  {
    title: 'Auto-Trading (coming next)',
    desc: 'Per-instrument toggles with risk guardrails: stake, max trades per day, consecutive loss cap, and daily loss limit.',
  },
  {
    title: 'Multi-Account Copy (coming next)',
    desc: 'Link multiple Deriv accounts and replicate trades with configurable stake multipliers.',
  },
];

export default function LandingPage() {
  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      {/* Hero */}
      <section className="mx-auto flex w-full max-w-4xl flex-col items-center px-6 py-24 text-center">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-4 py-1.5 text-sm text-cyan-400">
          <span className="dot-live h-1.5 w-1.5 rounded-full bg-cyan-400" />
          v3 — Live tick data, real signals
        </div>

        <h1 className="mb-4 bg-gradient-to-br from-white via-white/90 to-white/40 bg-clip-text text-5xl font-extrabold tracking-tight text-transparent md:text-6xl">
          BossMillan<span className="text-cyan-400">25</span>
        </h1>

        <p className="mb-8 max-w-xl text-lg text-white/50">
          Real-time digit signal scanner for Deriv synthetic indices. Confidence-scored signals for
          Matches, Differs, Over, and Under strategies — with full statistical reasoning.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/dashboard"
            className="rounded-xl bg-cyan-500 px-6 py-3 font-semibold text-black hover:bg-cyan-400 transition-colors"
          >
            Open Dashboard
          </Link>
          <Link
            href="/settings"
            className="rounded-xl border border-white/10 px-6 py-3 font-semibold text-white/70 hover:text-white hover:border-white/20 transition-colors"
          >
            Connect Deriv Account
          </Link>
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto w-full max-w-5xl px-6 pb-24">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="glass p-5">
              <h3 className="mb-2 font-semibold text-white">{f.title}</h3>
              <p className="text-sm text-white/40">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="mx-auto w-full max-w-3xl px-6 pb-24 text-center">
        <h2 className="mb-8 text-2xl font-bold text-white">Get started in 3 steps</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {[
            { step: '1', title: 'Connect Deriv', desc: 'Paste your Deriv API token in Settings. A read-only token is enough to scan ticks.' },
            { step: '2', title: 'Select instruments', desc: 'Toggle any synthetic indices in the sidebar. The scanner starts immediately.' },
            { step: '3', title: 'Trade on signals', desc: 'Click "Take Trade" on any signal card to see exact contract parameters for Deriv.' },
          ].map((s) => (
            <div key={s.step} className="glass p-5 text-center">
              <div className="mx-auto mb-3 flex h-8 w-8 items-center justify-center rounded-full bg-cyan-500/20 text-sm font-bold text-cyan-400">
                {s.step}
              </div>
              <h3 className="mb-2 font-semibold text-white">{s.title}</h3>
              <p className="text-sm text-white/40">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
