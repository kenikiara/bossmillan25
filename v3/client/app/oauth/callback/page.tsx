'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

const SERVER = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3001';

interface CallbackAccount {
  token: string;
  loginid: string;
  currency: string;
}

// Deriv's OAuth flow returns query params shaped like:
//   ?acct1=CR12345&token1=a1-...&cur1=USD
//   &acct2=VRTC678&token2=a1-...&cur2=USD
//   &acct3=...
// We parse all token{N}/acct{N}/cur{N} triples and POST them to the server.
function parseAccounts(search: string): CallbackAccount[] {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const map = new Map<number, Partial<CallbackAccount>>();
  for (const [k, v] of params.entries()) {
    const m = /^(token|acct|cur)(\d+)$/.exec(k);
    if (!m) continue;
    const idx = Number(m[2]);
    const slot = map.get(idx) || {};
    if (m[1] === 'token') slot.token   = v;
    if (m[1] === 'acct')  slot.loginid = v;
    if (m[1] === 'cur')   slot.currency = v;
    map.set(idx, slot);
  }
  const out: CallbackAccount[] = [];
  for (const slot of map.values()) {
    if (slot.token && slot.loginid) {
      out.push({
        token: slot.token,
        loginid: slot.loginid,
        currency: slot.currency || 'USD',
      });
    }
  }
  return out;
}

export default function OAuthCallback() {
  const router = useRouter();
  const [status, setStatus] = useState<'parsing' | 'sending' | 'success' | 'error'>('parsing');
  const [message, setMessage] = useState<string>('Reading authorization from Deriv…');
  const [accountCount, setAccountCount] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const accounts = parseAccounts(window.location.search);
    if (accounts.length === 0) {
      setStatus('error');
      setMessage('No accounts in callback URL. Did the OAuth flow get cancelled?');
      return;
    }

    setAccountCount(accounts.length);
    setStatus('sending');
    setMessage(`Storing ${accounts.length} account${accounts.length === 1 ? '' : 's'}…`);

    // Strip the sensitive query string from the address bar so tokens don't
    // sit in browser history. We do this BEFORE the fetch so the URL is clean
    // even if the user reloads while the request is in flight.
    try { window.history.replaceState({}, '', '/oauth/callback'); } catch { /* no-op */ }

    fetch(`${SERVER}/api/oauth/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accounts }),
    })
      .then(r => r.json().then(data => ({ ok: r.ok, data })))
      .then(({ ok, data }) => {
        if (!ok) {
          setStatus('error');
          setMessage(data.error || 'Server rejected the callback');
          return;
        }
        setStatus('success');
        setMessage(`Connected as ${data.account?.loginid ?? accounts[0].loginid}`);
        setTimeout(() => router.push('/dashboard'), 1500);
      })
      .catch(err => {
        setStatus('error');
        setMessage(err.message || 'Network error talking to local server');
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tone = status === 'error' ? '#ff4757' : status === 'success' ? '#00d68f' : '#00c8ff';

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'var(--bg)', padding: 24,
    }}>
      <div style={{
        width: 'min(440px, 90vw)', padding: 32,
        background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16,
        textAlign: 'center',
      }}>
        <div style={{
          width: 56, height: 56, borderRadius: '50%',
          background: tone + '20', border: `2px solid ${tone}40`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          margin: '0 auto 18px', fontSize: 26,
        }}>
          {status === 'success' ? '✓' : status === 'error' ? '✕' : '⟳'}
        </div>
        <h1 style={{ fontSize: 18, fontWeight: 700, color: '#fff', marginBottom: 8 }}>
          {status === 'success' ? 'Connected to Deriv'
            : status === 'error' ? 'Authorization failed'
            : 'Authorizing with Deriv'}
        </h1>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.55 }}>{message}</p>
        {accountCount > 1 && status !== 'error' && (
          <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 10 }}>
            {accountCount} accounts stored. Switch between them on the Settings page.
          </p>
        )}
        {status === 'error' && (
          <button
            onClick={() => router.push('/settings')}
            style={{
              marginTop: 18, padding: '8px 16px',
              background: 'var(--cyan)', color: '#000', fontWeight: 700,
              border: 'none', borderRadius: 8, cursor: 'pointer',
            }}
          >
            Back to Settings
          </button>
        )}
      </div>
    </div>
  );
}
