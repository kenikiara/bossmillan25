'use client';

import { useState, useEffect } from 'react';
import { useScanner } from '@/lib/scannerContext';
import { useRouter } from 'next/navigation';

const SERVER = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3001';

export default function SettingsPage() {
  const { derivConnected, account, connectDeriv, disconnectDeriv, serverConnected } = useScanner();
  const router = useRouter();

  const [token, setToken] = useState('');
  const [appId, setAppId] = useState('');
  const [currentAppId, setCurrentAppId] = useState('');
  const [aiKey, setAiKey] = useState('');
  const [aiKeyStatus, setAiKeyStatus] = useState<'none' | 'saving' | 'saved' | 'error'>('none');
  const [aiConfigured, setAiConfigured] = useState(false);
  const [showAiKey, setShowAiKey] = useState(false);
  const [loadingConnect, setLoadingConnect] = useState(false);
  const [loadingAppId, setLoadingAppId] = useState(false);
  const [error, setError] = useState('');
  const [appIdMsg, setAppIdMsg] = useState('');

  useEffect(() => {
    if (!serverConnected) return;
    fetch(`${SERVER}/health`)
      .then(r => r.json())
      .then(d => {
        setCurrentAppId(d.appId ?? '');
        setAiConfigured(!!d.aiConfigured);
      })
      .catch(() => {});

    // Load saved API key from localStorage
    const saved = localStorage.getItem('bm25-ai-key');
    if (saved) {
      setAiKey(saved);
      setAiConfigured(true);
    }
  }, [serverConnected]);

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
      setCurrentAppId(data.appId);
      setAppId('');
      setAppIdMsg('App ID updated.');
    } catch (err) {
      setAppIdMsg(err instanceof Error ? err.message : 'Failed to set App ID');
    } finally {
      setLoadingAppId(false);
    }
  };

  const handleSaveAiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiKey.trim()) return;
    setAiKeyStatus('saving');
    try {
      const res = await fetch(`${SERVER}/api/ai-key`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: aiKey.trim() }),
      });
      if (!res.ok) throw new Error('Failed to save');
      localStorage.setItem('bm25-ai-key', aiKey.trim());
      setAiConfigured(true);
      setAiKeyStatus('saved');
      setTimeout(() => setAiKeyStatus('none'), 3000);
    } catch {
      setAiKeyStatus('error');
    }
  };

  const handleClearAiKey = () => {
    localStorage.removeItem('bm25-ai-key');
    fetch(`${SERVER}/api/ai-key`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: '' }),
    }).catch(() => {});
    setAiKey('');
    setAiConfigured(false);
    setAiKeyStatus('none');
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoadingConnect(true);
    try {
      await connectDeriv(token.trim());
      setToken('');
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection failed');
    } finally {
      setLoadingConnect(false);
    }
  };

  const handleDisconnect = async () => {
    setLoadingConnect(true);
    await disconnectDeriv();
    setLoadingConnect(false);
  };

  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      <div className="mx-auto w-full max-w-2xl px-6 py-10">
        <h1 className="mb-1 text-2xl font-bold text-white">Settings</h1>
        <p className="mb-8 text-sm text-white/40">Manage your Deriv connection, AI assistant, and scanner preferences.</p>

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

        {/* AI Advisor API Key — highlighted at top */}
        <div className="glass mb-6 p-5" style={{ border: '1px solid rgba(0,200,255,0.2)', background: 'rgba(0,200,255,0.03)' }}>
          <div className="flex items-center gap-3 mb-1">
            <span style={{ fontSize: 20 }}>🤖</span>
            <p className="font-semibold text-white">AI Market Advisor — Anthropic API Key</p>
            {aiConfigured && (
              <span className="text-xs text-green-400 bg-green-400/10 border border-green-400/20 px-2 py-0.5 rounded-full">
                ✓ Configured
              </span>
            )}
          </div>
          <p className="mb-1 text-sm text-white/40">
            Required to use the AI Market Advisor. Get your key at{' '}
            <span className="font-mono text-cyan-400/80">console.anthropic.com</span>
            {' '}→ API Keys → Create Key.
          </p>
          <p className="mb-4 text-xs text-white/30">
            Your key is sent directly to the local server and never stored in any external service.
          </p>

          {aiConfigured ? (
            <div className="space-y-3">
              <div className="rounded-lg bg-green-500/10 border border-green-500/20 p-3 text-sm text-green-400 flex items-center gap-2">
                <span>✓</span>
                <span>AI Advisor is active. The AI can now analyze live market data and guide your trades.</span>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowAiKey(v => !v)}
                  className="text-sm text-white/40 hover:text-white/70 transition-colors"
                >
                  {showAiKey ? 'Hide' : 'Change key'}
                </button>
                <span className="text-white/20">|</span>
                <button
                  onClick={handleClearAiKey}
                  className="text-sm text-red-400/70 hover:text-red-400 transition-colors"
                >
                  Remove key
                </button>
              </div>
              {showAiKey && (
                <form onSubmit={handleSaveAiKey} className="flex gap-2 mt-2">
                  <input
                    type="password"
                    value={aiKey}
                    onChange={e => setAiKey(e.target.value)}
                    placeholder="sk-ant-api03-..."
                    className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder-white/20 focus:border-cyan-500/40 focus:outline-none font-mono"
                  />
                  <button type="submit" disabled={aiKeyStatus === 'saving'}
                    className="rounded-xl border border-cyan-500/30 px-4 py-2.5 text-sm text-cyan-400 hover:bg-cyan-500/10 transition-colors disabled:opacity-40">
                    {aiKeyStatus === 'saving' ? 'Saving...' : 'Update'}
                  </button>
                </form>
              )}
            </div>
          ) : (
            <form onSubmit={handleSaveAiKey} className="space-y-3">
              <div>
                <label className="mb-1.5 block text-sm text-white/50">Anthropic API Key</label>
                <input
                  type="password"
                  value={aiKey}
                  onChange={e => setAiKey(e.target.value)}
                  placeholder="sk-ant-api03-..."
                  required
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white placeholder-white/20 focus:border-cyan-500/40 focus:outline-none font-mono"
                />
                <p className="mt-1.5 text-xs text-white/30">
                  Starts with <span className="font-mono">sk-ant-api03-</span>. Paste the full key.
                </p>
              </div>
              {aiKeyStatus === 'error' && (
                <p className="text-sm text-red-400">Failed to save. Check the key format.</p>
              )}
              <button
                type="submit"
                disabled={aiKeyStatus === 'saving' || !aiKey.trim()}
                className="w-full rounded-xl py-3 font-semibold text-black transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                style={{ background: 'var(--cyan)' }}
              >
                {aiKeyStatus === 'saving' ? 'Activating AI...' : 'Activate AI Advisor'}
              </button>
            </form>
          )}
          {aiKeyStatus === 'saved' && (
            <p className="mt-2 text-sm text-green-400">✓ AI Advisor activated! Go to Dashboard to use it.</p>
          )}
        </div>

        {/* App ID */}
        <div className="glass mb-6 p-5">
          <p className="mb-1 font-semibold text-white">Deriv App ID</p>
          <p className="mb-4 text-sm text-white/40">
            Register at <span className="font-mono text-cyan-400/80">developers.deriv.com</span> to get your App ID.
          </p>
          {currentAppId && (
            <div className="mb-3 flex items-center gap-2 text-sm">
              <span className="text-white/40">Current App ID:</span>
              <span className="font-mono text-cyan-400">{currentAppId}</span>
              {currentAppId === '1089' && (
                <span className="text-[11px] text-amber-400/70">(public demo)</span>
              )}
            </div>
          )}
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
        </div>

        {/* Deriv account */}
        <div className="glass mb-6 p-5">
          <p className="mb-1 font-semibold text-white">Deriv Account</p>
          <p className="mb-4 text-sm text-white/40">
            Generate a token at <span className="font-mono text-cyan-400/80">app.deriv.com → API Token</span>.
            Use <strong className="text-white/60">Read + Trade</strong> scope for auto-trading.
          </p>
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
              <button onClick={handleDisconnect} disabled={loadingConnect}
                className="w-full rounded-xl border border-red-500/30 py-2.5 text-sm text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-50">
                {loadingConnect ? 'Disconnecting...' : 'Disconnect'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleConnect} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm text-white/50">API Token</label>
                <input
                  type="password" value={token} onChange={e => setToken(e.target.value)}
                  placeholder="Paste your Deriv API token" required disabled={!serverConnected}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white placeholder-white/20 focus:border-cyan-500/40 focus:outline-none disabled:opacity-40"
                />
              </div>
              {error && <div className="rounded-lg bg-red-500/10 border border-red-500/20 px-4 py-3 text-sm text-red-400">{error}</div>}
              <button type="submit" disabled={loadingConnect || !serverConnected || !token.trim()}
                className="w-full rounded-xl bg-cyan-500 py-3 font-semibold text-black hover:bg-cyan-400 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                {loadingConnect ? 'Connecting...' : 'Connect Deriv Account'}
              </button>
            </form>
          )}
        </div>

        <div className="glass p-5 text-sm text-white/40">
          <p className="mb-2 font-semibold text-white/60">About</p>
          <p>BossMillan25 v3 — Local scanner. API tokens and keys are only sent to your local server (localhost:3001) and never transmitted to external services.</p>
        </div>
      </div>
    </div>
  );
}
