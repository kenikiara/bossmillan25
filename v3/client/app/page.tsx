'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import Header from '@/components/Header';

const SERVER = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3001';

interface HealthSnapshot {
  appRegistered: boolean;
  appName: string | null;
  markupPct: number;
}

interface CalibrationBin {
  strategy: string;
  midConfidence: number;
  trueWinRate: number;
  count: number;
}

export default function LandingPage() {
  const [health, setHealth]   = useState<HealthSnapshot | null>(null);
  const [calBins, setCalBins] = useState<CalibrationBin[]>([]);

  useEffect(() => {
    fetch(`${SERVER}/health`).then(r => r.json()).then((d) => {
      setHealth({
        appRegistered: !!d.appRegistered,
        appName: d.appName ?? null,
        markupPct: d.markupPct ?? 0,
      });
    }).catch(() => {});
    fetch(`${SERVER}/api/calibration`).then(r => r.json()).then((d) => {
      if (d.loaded && Array.isArray(d.bins)) setCalBins(d.bins);
    }).catch(() => {});
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      <Header />
      <div className="flex flex-1 flex-col overflow-y-auto">

        {/* Hero */}
        <section className="mx-auto flex w-full max-w-5xl flex-col items-center px-4 sm:px-6 py-16 sm:py-24 text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-4 py-1.5 text-xs sm:text-sm text-cyan-400">
            <span className="dot-live h-1.5 w-1.5 rounded-full bg-cyan-400" />
            v3 — Multi-product · calibrated · OAuth-secure
          </div>

          <h1 className="mb-5 bg-gradient-to-br from-white via-white/90 to-white/40 bg-clip-text text-4xl sm:text-5xl md:text-6xl font-extrabold tracking-tight text-transparent">
            Trade the math.<br/>
            Not <span className="text-cyan-400">marketing copy.</span>
          </h1>

          <p className="mb-10 max-w-2xl text-base sm:text-lg text-white/55 leading-relaxed">
            A signal scanner for Deriv synthetic indices that publishes its own calibration chart.
            Three product engines — digits, multipliers, accumulators — each running through a
            risk-managed Plan A or Plan B framework with half-Kelly sizing. No AI hype. No invented
            confidence numbers. Every claim is testable.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 mb-10">
            <Link href="/dashboard"
              className="rounded-xl bg-cyan-500 px-6 py-3 font-semibold text-black hover:bg-cyan-400 transition-colors text-sm sm:text-base">
              Open Dashboard
            </Link>
            <Link href="/settings"
              className="rounded-xl border border-white/10 px-6 py-3 font-semibold text-white/70 hover:text-white hover:border-white/20 transition-colors text-sm sm:text-base">
              Connect with Deriv
            </Link>
          </div>

          {/* Live evidence row */}
          <div className="grid grid-cols-3 gap-3 max-w-2xl w-full">
            <Evidence
              value={calBins.length > 0 ? `${calBins.length}` : '—'}
              label="Calibrated buckets"
              hint="Predicted vs actual, public"
              tone={calBins.length > 0 ? 'good' : 'neutral'}
            />
            <Evidence
              value={calBins.length > 0 ? `${calBins.reduce((s, b) => s + b.count, 0).toLocaleString()}` : '—'}
              label="Backtest samples"
              hint="Out-of-sample only"
              tone={calBins.length > 0 ? 'good' : 'neutral'}
            />
            <Evidence
              value={health?.appRegistered ? `${health.markupPct}%` : '—'}
              label="App markup"
              hint={health?.appRegistered ? 'Disclosed transparently' : 'Not yet registered'}
              tone={health?.appRegistered ? 'cyan' : 'neutral'}
            />
          </div>
        </section>

        {/* The three honest pillars */}
        <section className="mx-auto w-full max-w-5xl px-4 sm:px-6 pb-16 sm:pb-24">
          <SectionTitle eyebrow="Why this exists" title="Three things every other Deriv tool gets wrong" />
          <div className="grid gap-4 md:grid-cols-3">
            <Pillar
              num="01"
              title="Calibrated confidence, not vibes"
              body={[
                'Most tools show a confidence number that nobody validated.',
                'This one shows you the chart — predicted vs actual win rate, per confidence bucket, on out-of-sample data. If the dots are off the diagonal, the model is lying.',
              ]}
              link={{ href: '/history', label: 'See calibration chart →' }}
            />
            <Pillar
              num="02"
              title="Three products, one validation pipeline"
              body={[
                'Digits are statistical pattern plays. Multipliers are trend plays. Accumulators are quiet-regime plays.',
                'Each runs through the same Plan A or Plan B risk framework — half-Kelly, drawdown brake, regime gate, settlement watchdog.',
              ]}
              link={{ href: '/dashboard', label: 'Open the dashboard →' }}
            />
            <Pillar
              num="03"
              title="OAuth-secure, markup-disclosed"
              body={[
                'Connect via Deriv’s OAuth flow — no API tokens to paste, no passwords leave Deriv.',
                health?.appRegistered && health.markupPct > 0
                  ? `This app charges a transparent ${health.markupPct}% markup on each trade routed through it. That funds development.`
                  : 'When the app is registered with a markup, that markup is shown on the Settings page automatically.',
              ]}
              link={{ href: '/settings', label: 'See connection options →' }}
            />
          </div>
        </section>

        {/* Calibration preview band */}
        <section className="mx-auto w-full max-w-5xl px-4 sm:px-6 pb-16 sm:pb-24">
          <SectionTitle eyebrow="The credibility piece" title="Predicted vs actual — the chart most tools won't show" />
          <div className="glass p-6 sm:p-8">
            <div className="grid md:grid-cols-2 gap-6 items-center">
              <CalibrationMiniChart bins={calBins} />
              <div>
                <p className="text-sm text-white/60 leading-relaxed mb-3">
                  Every dot is a confidence bucket from a real backtest. Closer to the diagonal means
                  the model&apos;s confidence number is honest. Off the diagonal means it&apos;s wrong, and
                  you should size accordingly.
                </p>
                <p className="text-sm text-white/60 leading-relaxed mb-3">
                  We publish this chart on the History page. We don&apos;t hide buckets that look bad. If
                  the dots cluster around 50% on a strategy that claims 80% confidence, that&apos;s a
                  dealbreaker — and you should be able to see it before you risk a dollar.
                </p>
                <Link href="/history" className="text-sm text-cyan-400 hover:text-cyan-300 font-semibold">
                  See the live calibration chart →
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Three products */}
        <section className="mx-auto w-full max-w-5xl px-4 sm:px-6 pb-16 sm:pb-24">
          <SectionTitle eyebrow="The product surface" title="Three engines for three different regimes" />
          <div className="grid gap-4 md:grid-cols-3">
            <ProductCard
              tag="📊 Digits"
              tint="#00d68f"
              title="Statistical pattern engine"
              regime="Random-walk noise"
              body="Matches, Differs, Over, Under. A chi-squared gate filters out signals that are statistically indistinguishable from random — the most important honesty check in this whole project."
            />
            <ProductCard
              tag="⚡ Multipliers"
              tint="#00c8ff"
              title="Trend + ATR-sized SL/TP"
              regime="Sustained directional moves"
              body="EMA spread + slope alignment + breakout detection on 1-minute candles. Stop-loss and take-profit sized to recent ATR. R:R of ~1.67. Trailing-stop UI for live position management."
            />
            <ProductCard
              tag="🌱 Accumulators"
              tint="#4f8ef7"
              title="Quiet-regime compounding"
              regime="Range-bound consolidation"
              body="Fires when ATR drops materially below baseline AND recent range is compressed AND price isn't breaking out. Growth rate auto-selected from your account's available rates."
            />
          </div>
        </section>

        {/* Plan A vs Plan B */}
        <section className="mx-auto w-full max-w-5xl px-4 sm:px-6 pb-16 sm:pb-24">
          <SectionTitle eyebrow="Risk-managed automation" title="Plan A or Plan B — pick your discipline" />
          <div className="grid gap-4 md:grid-cols-2">
            <PlanCard
              name="Plan A"
              tagline="The Confident Architect"
              accent="#00d68f"
              points={[
                'Half-Kelly sizing against calibrated win rate',
                '58%+ calibrated win-rate gate',
                'Up to 3 active trades · 5% daily loss limit',
                'Stops on 3 consecutive losses',
                'For growing small accounts steadily',
              ]}
            />
            <PlanCard
              name="Plan B"
              tagline="The Precision Sniper"
              accent="#00c8ff"
              points={[
                'Two-layer filter: stats + regime gate',
                '65%+ calibrated win-rate gate',
                '1 active trade max · 8% daily loss · 1-hour cooldown after losses',
                '5-min minimum hold between entries',
                'For patient operators willing to wait for high-conviction setups',
              ]}
            />
          </div>
        </section>

        {/* Copy trading */}
        <section className="mx-auto w-full max-w-5xl px-4 sm:px-6 pb-16 sm:pb-24">
          <SectionTitle eyebrow="The social layer" title="Mirror traders you trust — with the math to verify them" />
          <div className="glass p-6 sm:p-8 grid md:grid-cols-[1fr_auto] gap-6 items-center">
            <p className="text-sm text-white/60 leading-relaxed">
              Look up any Deriv trader by their read-only token. See total trades, win rate, average
              profit/loss, copier count, performance probability — all from Deriv&apos;s own copy-trading
              API. Set asset and stake filters, hit Start, and Deriv mirrors the trades to your account.
              Every trader stat sits next to our calibrated confidence numbers — the trader&apos;s claim
              and an independent honesty check, side by side.
            </p>
            <Link href="/copy-traders"
              className="rounded-xl bg-cyan-500 px-5 py-2.5 font-semibold text-black hover:bg-cyan-400 transition-colors text-sm whitespace-nowrap">
              Browse Copy Traders
            </Link>
          </div>
        </section>

        {/* What we don't claim */}
        <section className="mx-auto w-full max-w-5xl px-4 sm:px-6 pb-16 sm:pb-24">
          <SectionTitle eyebrow="The honest part" title="What this tool does not promise" />
          <div className="glass p-6 sm:p-8">
            <ul className="space-y-3 text-sm text-white/55 leading-relaxed">
              <Disclaim>This isn&apos;t a money-printer. Trading synthetic indices has negative expected value by default; an edge has to be earned and validated.</Disclaim>
              <Disclaim>Confidence scores don&apos;t mean anything until the calibration chart shows them clustering near the diagonal. We render that chart honestly even when our numbers look bad.</Disclaim>
              <Disclaim>Multipliers and accumulators are leveraged products. Stake-bounded loss is still loss. Sizing is half-Kelly with a hard 8% bankroll cap, not a guarantee.</Disclaim>
              <Disclaim>If you trade through a registered version of this app, Deriv may charge an app markup that&apos;s routed to the developer. The markup is shown on Settings whenever it&apos;s non-zero.</Disclaim>
              <Disclaim>This is not financial advice. Past performance — including any backtest result you see here — does not predict future returns.</Disclaim>
            </ul>
          </div>
        </section>

        {/* Quickstart */}
        <section className="mx-auto w-full max-w-5xl px-4 sm:px-6 pb-16 sm:pb-24">
          <SectionTitle eyebrow="Three steps" title="Get from connected to first trade" />
          <div className="grid gap-4 md:grid-cols-3">
            <Step n="1" title="Connect" body="Settings → Connect with Deriv. OAuth round-trip stores tokens server-side only — never in your browser." />
            <Step n="2" title="Watch" body="Pick instruments in the left sidebar. Tick + 1-min candle streams start immediately for all three product engines." />
            <Step n="3" title="Trade" body="Manually from signal cards, or run Plan A / Plan B with one click. Ctrl+K opens the command palette anywhere." />
          </div>
        </section>

        {/* Footer */}
        <footer className="border-t border-white/[0.06] mt-auto">
          <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 py-8 grid md:grid-cols-3 gap-6 text-sm">
            <div>
              <p className="font-semibold text-white mb-2">BossMillan<span className="text-cyan-400">25</span></p>
              <p className="text-white/40 text-xs leading-relaxed mb-2">
                Open-source signal scanner and risk-managed executor for Deriv synthetic indices.
                Three product engines (digits, multipliers, accumulators), one validation pipeline,
                publicly published calibration. Built to be honest first.
              </p>
              <p className="text-white/30 text-[11px] font-mono">
                <a href="https://github.com/kenikiara/bossmillan25" target="_blank" rel="noopener noreferrer"
                  className="hover:text-cyan-400 transition-colors">
                  github.com/kenikiara/bossmillan25
                </a>
              </p>
            </div>
            <div>
              <p className="font-semibold text-white/60 mb-2 text-xs uppercase tracking-wider">Pages</p>
              <ul className="space-y-1.5 text-white/45">
                <li><Link href="/dashboard"     className="hover:text-white">Dashboard</Link></li>
                <li><Link href="/history"       className="hover:text-white">History &amp; calibration</Link></li>
                <li><Link href="/copy-traders"  className="hover:text-white">Copy Traders</Link></li>
                <li><Link href="/auto-trading"  className="hover:text-white">Auto-Trading</Link></li>
                <li><Link href="/settings"      className="hover:text-white">Settings</Link></li>
              </ul>
            </div>
            <div>
              <p className="font-semibold text-white/60 mb-2 text-xs uppercase tracking-wider">Status</p>
              <ul className="space-y-1.5 text-white/45 text-xs font-mono">
                <li>App: {health?.appRegistered ? `${health.appName} · ${health.markupPct}% markup` : 'unregistered (dev id 1089)'}</li>
                <li>Calibration: {calBins.length > 0 ? `${calBins.length} buckets loaded` : 'awaiting backtest run'}</li>
              </ul>
            </div>
          </div>
        </footer>

      </div>
    </div>
  );
}

// ── Building blocks ──────────────────────────────────────────────────────────

function Evidence({ value, label, hint, tone }: { value: string; label: string; hint: string; tone: 'good' | 'cyan' | 'neutral' }) {
  const color = tone === 'good' ? '#00d68f' : tone === 'cyan' ? '#00c8ff' : '#fff';
  return (
    <div className="glass p-3 text-center">
      <div style={{ fontSize: 18, fontWeight: 800, color, fontFamily: 'monospace' }}>{value}</div>
      <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginTop: 3 }}>{label}</div>
      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2, opacity: 0.7 }}>{hint}</div>
    </div>
  );
}

function SectionTitle({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="mb-8 text-center">
      <p className="text-[11px] font-semibold tracking-[0.15em] text-cyan-400 uppercase mb-2">{eyebrow}</p>
      <h2 className="text-2xl sm:text-3xl font-bold text-white">{title}</h2>
    </div>
  );
}

function Pillar({ num, title, body, link }: { num: string; title: string; body: string[]; link: { href: string; label: string } }) {
  return (
    <div className="glass p-6 flex flex-col">
      <div className="text-xs font-mono text-cyan-400/60 mb-3">{num}</div>
      <h3 className="font-semibold text-white text-base mb-3">{title}</h3>
      <div className="flex-1 space-y-2">
        {body.map((p, i) => <p key={i} className="text-sm text-white/55 leading-relaxed">{p}</p>)}
      </div>
      <Link href={link.href} className="text-sm text-cyan-400 hover:text-cyan-300 font-semibold mt-4">{link.label}</Link>
    </div>
  );
}

function ProductCard({ tag, tint, title, regime, body }: { tag: string; tint: string; title: string; regime: string; body: string }) {
  return (
    <div className="glass p-6" style={{ borderColor: tint + '33' }}>
      <span style={{
        display: 'inline-block', fontSize: 10, fontWeight: 700, letterSpacing: '0.08em',
        background: tint + '20', color: tint,
        border: `1px solid ${tint}40`, borderRadius: 4, padding: '2px 7px',
        marginBottom: 12,
      }}>{tag}</span>
      <h3 className="font-semibold text-white text-base mb-1">{title}</h3>
      <p className="text-[10px] uppercase tracking-wider text-white/40 mb-3">Regime fit · {regime}</p>
      <p className="text-sm text-white/55 leading-relaxed">{body}</p>
    </div>
  );
}

function PlanCard({ name, tagline, accent, points }: { name: string; tagline: string; accent: string; points: string[] }) {
  return (
    <div className="glass p-6" style={{ borderColor: accent + '33' }}>
      <div className="flex items-baseline gap-3 mb-4">
        <h3 className="text-xl font-bold text-white">{name}</h3>
        <span className="text-sm" style={{ color: accent }}>{tagline}</span>
      </div>
      <ul className="space-y-2 text-sm text-white/60">
        {points.map((p, i) => (
          <li key={i} className="flex gap-2">
            <span style={{ color: accent, flexShrink: 0 }}>·</span>
            <span>{p}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Step({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <div className="glass p-5 text-center">
      <div className="mx-auto mb-3 flex h-8 w-8 items-center justify-center rounded-full bg-cyan-500/20 text-sm font-bold text-cyan-400">
        {n}
      </div>
      <h3 className="font-semibold text-white mb-2">{title}</h3>
      <p className="text-sm text-white/45 leading-relaxed">{body}</p>
    </div>
  );
}

function Disclaim({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <span className="text-amber-400/70 flex-shrink-0">·</span>
      <span>{children}</span>
    </li>
  );
}

// Mini calibration chart — same logic as components/CalibrationChart but smaller
// and self-contained so the landing page doesn't depend on the full version.
function CalibrationMiniChart({ bins }: { bins: CalibrationBin[] }) {
  const W = 280, H = 220, PAD = 24;
  const lo = 0.4, hi = 1.0;
  const sx = (v: number) => PAD + ((v - lo) / (hi - lo)) * (W - PAD * 2);
  const sy = (v: number) => H - PAD - ((v - lo) / (hi - lo)) * (H - PAD * 2);
  const maxCount = Math.max(1, ...bins.map(b => b.count));
  const colors: Record<string, string> = {
    MATCHES: '#00d68f', DIFFERS: '#8b5cf6', OVER: '#00c8ff', UNDER: '#ff4757',
    MULTUP: '#00d68f', MULTDOWN: '#ff4757', ACCU: '#4f8ef7',
  };

  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`}
      style={{ display: 'block', background: 'var(--surface-2)', borderRadius: 10 }}>
      {/* gridlines */}
      {[0.5, 0.6, 0.7, 0.8, 0.9, 1.0].map(t => (
        <g key={t}>
          <line x1={sx(t)} y1={PAD} x2={sx(t)} y2={H - PAD} stroke="var(--border)" strokeWidth={0.4} strokeDasharray="2,3" />
          <line x1={PAD} y1={sy(t)} x2={W - PAD} y2={sy(t)} stroke="var(--border)" strokeWidth={0.4} strokeDasharray="2,3" />
        </g>
      ))}
      {/* diagonal */}
      <line x1={sx(lo)} y1={sy(lo)} x2={sx(hi)} y2={sy(hi)} stroke="#fff" strokeWidth={1} strokeDasharray="4,4" opacity={0.3} />
      {/* axes labels */}
      <text x={W / 2} y={H - 6} fontSize={9} fill="var(--text-muted)" textAnchor="middle">predicted</text>
      <text x={10} y={H / 2} fontSize={9} fill="var(--text-muted)" textAnchor="middle"
        transform={`rotate(-90 10 ${H / 2})`}>actual</text>
      {/* dots */}
      {bins.length === 0 ? (
        <text x={W / 2} y={H / 2} fontSize={11} fill="var(--text-muted)" textAnchor="middle">
          Run a backtest to populate
        </text>
      ) : bins.map((b, i) => {
        const r = 2 + 5 * Math.sqrt(b.count / maxCount);
        const c = colors[b.strategy] || '#888';
        return (
          <circle key={i}
            cx={sx(Math.min(hi, Math.max(lo, b.midConfidence)))}
            cy={sy(Math.min(hi, Math.max(lo, b.trueWinRate)))}
            r={r} fill={c} fillOpacity={0.55} stroke={c} strokeWidth={1} />
        );
      })}
    </svg>
  );
}
