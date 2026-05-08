'use client';

import { useState, useEffect, useCallback } from 'react';
import { useScanner } from '@/lib/scannerContext';
import Header from '@/components/Header';

const SERVER = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3001';

interface StoredAccount {
  loginid: string;
  currency: string;
  tokenMasked: string;
}

interface HealthSnapshot {
  appId: string;
  appRegistered: boolean;
  appName: string | null;
  markupPct: number;
  accounts: StoredAccount[];
  activeLoginid: string | null;
}

export default function SettingsPage() {
  const { derivConnected, account, serverConnected } = useScanner();

  const [health, setHealth] = useState<HealthSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [appId, setAppId] = useState('');
  const [appIdMsg, setAppIdMsg] = useState('');
  const [loadingAppId, setLoadingAppId] = useState(false);
  const [apiToken, setApiToken] = useState('');
  const [tokenLoading, setTokenLoading] = useState(false);

  const refreshHealth = useCallback(async () => {
    if (!serverConnected) return;
    try {
      const res = await fetch(`${SERVER}/health`);
      const d = await res.json();
      setHealth({
        appId: d.appId,
        appRegistered: !!d.appRegistered,
        appName: d.appName ?? null,
        markupPct: d.markupPct ?? 0,
        accounts: d.accounts ?? [],
        activeLoginid: d.activeLoginid ?? null,
      });
    } catch { /* ignore */ }
  }, [serverConnected]);

  useEffect(() => { refreshHealth(); }, [refreshHealth, derivConnected, account]);

  const handleConnectToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setTokenLoading(true);
    try {
      const res = await fetch(`${SERVER}/api/connect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: apiToken.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Authorization failed');
      setApiToken('');
      refreshHealth();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect');
    } finally {
      setTokenLoading(false);
    }
  };

  const handleConnectOAuth = async () => {
    setError('');
    setLoading(true);
    try {
      const res = await fetch(`${SERVER}/api/oauth/login-url`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'OAuth not available');
      window.location.href = data.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start OAuth');
      setLoading(false);
    }
  };

  const handleSwitch = async (loginid: string) => {
    setError('');
    try {
      const res = await fetch(`${SERVER}/api/oauth/switch`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginid }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || 'Switch failed');
      }
      refreshHealth();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Switch failed');
    }
  };

  const handleLogout = async () => {
    await fetch(`${SERVER}/api/oauth/logout`, { method: 'POST' });
    refreshHealth();
  };

  const handleSetAppId = async (e: React.FormEvent) => {
    e.preventDefault();
    setAppIdMsg('');
    setLoadingAppId(true);
    try {
      const res = await fetch(`${SERVER}/api/app-id`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appId: appId.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setAppId('');
      setAppIdMsg('App ID updated.');
      refreshHealth();
    } catch (err) {
      setAppIdMsg(err instanceof Error ? err.message : 'Failed to set App ID');
    } finally {
      setLoadingAppId(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      <Header />
      <div className="flex flex-1 flex-col overflow-y-auto">
        <div className="mx-auto w-full max-w-2xl px-4 sm:px-6 py-8 sm:py-10">
        <h1 className="mb-1 text-2xl font-bold text-white">Settings</h1>
        <p className="mb-8 text-sm text-white/40">Manage your Deriv connection and scanner preferences.</p>

        {/* Server status */}
        <div className="glass mb-6 p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-semibold text-white">Scanner server</p>
              <p className="text-sm text-white/40">Running locally at localhost:3001</p>
            </div>
            <div className={`flex items-center gap-2 text-sm ${serverConnected ? 'text-green-400' : 'text-red-400'}`}>
              <span className="h-2 w-2 rounded-full bg-current" />
              {serverConnected ? 'Online' : 'Offline — start the server'}
            </div>
          </div>
        </div>

        {/* Deriv account — OAuth flow */}
        <div className="glass mb-6 p-5">
          <div className="flex items-baseline justify-between mb-1">
            <p className="font-semibold text-white">Deriv Account</p>
            {health?.appRegistered && (
              <span className="text-[11px] text-cyan-400/70">
                via {health.appName} (app {health.appId})
              </span>
            )}
          </div>

          {!health?.appRegistered ? (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-4 mb-3 text-sm text-amber-300">
              <p className="font-semibold mb-1">App not registered with Deriv</p>
              <p className="text-xs leading-relaxed text-amber-300/80">
                The OAuth login is unavailable until the server admin runs{' '}
                <code className="font-mono bg-black/30 px-1 rounded">npm run register-app</code>.
                Falls back to public dev id <span className="font-mono">1089</span> meanwhile.
              </p>
            </div>
          ) : null}

          {derivConnected && account ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-green-500/10 border border-green-500/20 p-4">
                <div className="mb-2 flex items-center gap-2 text-green-400">
                  <span className="h-2 w-2 rounded-full bg-green-400" />
                  <span className="font-semibold">Connected</span>
                </div>
                <div className="space-y-1 text-sm text-white/60">
                  <div className="flex justify-between"><span>Account ID</span><span className="font-mono text-white">{account.loginid}</span></div>
                  {account.balance !== undefined && (
                    <div className="flex justify-between"><span>Balance</span><span className="font-mono text-white">{account.balance} {account.currency}</span></div>
                  )}
                </div>
              </div>

              {/* Multi-account switcher */}
              {(health?.accounts?.length ?? 0) > 1 && (
                <div>
                  <p className="mb-2 text-xs text-white/40 uppercase tracking-wider">Switch account</p>
                  <div className="flex flex-col gap-1.5">
                    {health!.accounts.map(a => {
                      const isActive = a.loginid === health!.activeLoginid;
                      return (
                        <button
                          key={a.loginid}
                          onClick={() => !isActive && handleSwitch(a.loginid)}
                          disabled={isActive}
                          className={`flex justify-between items-center px-3 py-2 rounded-lg border text-sm font-mono transition-colors ${
                            isActive
                              ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
                              : 'bg-white/[0.02] border-white/10 text-white/60 hover:text-white hover:bg-white/[0.04]'
                          }`}
                        >
                          <span>{a.loginid}</span>
                          <span className="text-xs">{a.currency} · {a.tokenMasked}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <button onClick={handleLogout}
                className="w-full rounded-xl border border-red-500/30 py-2.5 text-sm text-red-400 hover:bg-red-500/10 transition-colors">
                Disconnect & forget all stored tokens
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {error && <div className="rounded-lg bg-red-500/10 border border-red-500/20 px-4 py-3 text-sm text-red-400">{error}</div>}

              {/* API token login */}
              <div>
                <p className="mb-2 text-xs text-white/40 uppercase tracking-wider">API Token</p>
                <p className="mb-3 text-sm text-white/40 leading-relaxed">
                  Paste an API token from{' '}
                  <span className="font-mono text-cyan-400/80">app.deriv.com/account/api-token</span>.
                  Use a token with <strong className="text-white/60">Read + Trade</strong> scope.
                </p>
                <form onSubmit={handleConnectToken} className="flex gap-2">
                  <input
                    type="password"
                    value={apiToken}
                    onChange={e => setApiToken(e.target.value)}
                    placeholder="a1-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                    className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder-white/20 focus:border-cyan-500/40 focus:outline-none font-mono"
                  />
                  <button
                    type="submit"
                    disabled={tokenLoading || !serverConnected || !apiToken.trim()}
                    className="rounded-xl bg-cyan-500 px-5 py-2.5 font-semibold text-black hover:bg-cyan-400 transition-colors disabled:opacity-40 disabled:cursor-not-allowed text-sm"
                  >
                    {tokenLoading ? 'Connecting…' : 'Connect'}
                  </button>
                </form>
              </div>

              {/* OAuth divider — only shown when app is registered */}
              {health?.appRegistered && (
                <>
                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-px bg-white/10" />
                    <span className="text-xs text-white/30">or</span>
                    <div className="flex-1 h-px bg-white/10" />
                  </div>
                  <button onClick={handleConnectOAuth}
                    disabled={loading || !serverConnected}
                    className="w-full rounded-xl border border-white/10 py-2.5 text-sm font-semibold text-white/70 hover:text-white hover:border-white/20 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                    {loading ? 'Redirecting…' : 'Connect with Deriv OAuth'}
                  </button>
                </>
              )}

              <p className="text-[11px] text-white/30 leading-relaxed">
                Tokens are stored on your local server only and never sent to any third party.
              </p>
            </div>
          )}
        </div>

        {/* Markup disclosure (only when registered with non-zero markup) */}
        {health?.appRegistered && health.markupPct > 0 && (
          <div className="glass mb-6 p-5" style={{ border: '1px solid rgba(0,200,255,0.2)' }}>
            <p className="font-semibold text-white mb-1">Markup disclosure</p>
            <p className="text-xs text-white/50 leading-relaxed">
              This app is registered with Deriv with a <span className="text-cyan-400 font-semibold">{health.markupPct}%</span> markup
              on each trade. The markup is applied by Deriv and routed to the app developer to fund continued development.
              All other broker fees and conditions are unchanged. You can verify any app&apos;s markup at any time on{' '}
              <span className="font-mono text-cyan-400/80">api.deriv.com → app_list</span>.
            </p>
          </div>
        )}

        {/* App ID override (advanced) */}
        <details className="glass mb-6 p-5">
          <summary className="cursor-pointer font-semibold text-white text-sm">Advanced: override App ID</summary>
          <p className="mt-3 mb-4 text-sm text-white/40 leading-relaxed">
            By default the server uses the app ID from <span className="font-mono">server/data/app.json</span>{' '}
            (set by <span className="font-mono">npm run register-app</span>). You can temporarily override it here for testing.
          </p>
          <div className="mb-3 flex items-center gap-2 text-sm">
            <span className="text-white/40">Current App ID:</span>
            <span className="font-mono text-cyan-400">{health?.appId ?? '—'}</span>
            {health?.appId === '1089' && <span className="text-[11px] text-amber-400/70">(public demo)</span>}
          </div>
          <form onSubmit={handleSetAppId} className="flex gap-2">
            <input
              type="text" value={appId} onChange={e => setAppId(e.target.value)}
              placeholder="Enter your numeric App ID"
              disabled={!serverConnected}
              className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder-white/20 focus:border-cyan-500/40 focus:outline-none disabled:opacity-40"
            />
            <button type="submit" disabled={loadingAppId || !serverConnected || !appId.trim()}
              className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-white/70 hover:text-white hover:border-white/20 transition-colors disabled:opacity-40">
              {loadingAppId ? 'Saving...' : 'Set'}
            </button>
          </form>
          {appIdMsg && <p className={`mt-2 text-sm ${appIdMsg.includes('updated') ? 'text-green-400' : 'text-red-400'}`}>{appIdMsg}</p>}
        </details>

        <div className="glass p-5 text-sm text-white/50 leading-relaxed">
          <p className="mb-2 font-semibold text-white/80">About BossMillan<span className="text-cyan-400">25</span></p>
          <p className="mb-3">
            A real-time signal scanner and risk-managed trade executor for Deriv synthetic indices.
            Three product engines run side by side — <strong className="text-white/70">digit signals</strong> (statistical pattern detection),
            <strong className="text-white/70"> multipliers</strong> (trend with ATR-sized stops),
            and <strong className="text-white/70">accumulators</strong> (compounding plays in quiet regimes).
          </p>
          <p className="mb-3">
            Every signal&apos;s confidence number is calibrated against out-of-sample backtest data —
            we publish the predicted-vs-actual chart on the History page so you can verify the
            numbers mean what they claim. The bot can run in <strong className="text-white/70">Plan A</strong> (half-Kelly,
            steady) or <strong className="text-white/70">Plan B</strong> (regime-gated, patient) — both with hard daily-loss
            and drawdown brakes.
          </p>
          <p className="mb-3">
            Connection is via Deriv&apos;s OAuth flow — your password never touches this app, and tokens
            are stored on your local server only, never in the browser. If a markup is configured,
            it&apos;s disclosed in the dedicated card above whenever it&apos;s non-zero.
          </p>
          <p className="text-xs text-white/30 mt-4 pt-4 border-t border-white/10">
            Press <kbd className="font-mono bg-black/30 px-1.5 py-0.5 rounded text-white/60">Ctrl + K</kbd> anywhere
            to open the command palette. Source: <span className="font-mono text-cyan-400/60">github.com/kenikiara/bossmillan25</span>
          </p>
        </div>
        </div>
      </div>
    </div>
  );
}
