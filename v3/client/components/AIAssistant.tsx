'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { useScanner } from '@/lib/scannerContext';
import Link from 'next/link';

const SERVER = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3001';

const QUICK_QUESTIONS = [
  'Analyze the current market',
  'How many runs should I take?',
  'Best signal right now?',
  "What's my risk?",
  'King of Deriv strategy?',
];

interface Msg { role: 'user' | 'assistant'; text: string; ts: number }
interface Session { id: string; ts: number; preview: string; messages: Msg[] }

const SESSION_KEY = 'bm25-ai-sessions';
const MAX_SESSIONS = 10;

function loadSessions(): Session[] {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || '[]'); } catch { return []; }
}
function saveSessions(s: Session[]) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(s.slice(0, MAX_SESSIONS)));
}

export default function AIAssistant() {
  const { signals, lhfSignals, recentDigits, account, watchedSymbols, botStatus } = useScanner();
  const [messages, setMessages] = useState<Msg[]>([{
    role: 'assistant', ts: Date.now(),
    text: "👋 I'm BossMillan AI — your personal Deriv market analyst.\n\nI analyze live signals, recommend how many runs to take, and guide you to the best trades. Ask me anything or tap a quick question.",
  }]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [hasKey, setHasKey] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sessionIdRef = useRef(String(Date.now()));

  useEffect(() => {
    setSessions(loadSessions());
    setHasKey(!!localStorage.getItem('bm25-ai-key'));
  }, []);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, loading]);

  const buildContext = useCallback(() => ({
    watchedSymbols: [...watchedSymbols],
    account: account ? { balance: account.balance, currency: account.currency } : null,
    topSignals: [...signals.values()].sort((a, b) => b.confidence - a.confidence).slice(0, 5).map(s => ({
      symbol: s.symbol, strategy: s.strategy,
      confidence: Math.round(s.confidence * 100) + '%',
      digit: s.digit, barrier: s.barrier, entry: s.suggestedEntry,
    })),
    topLHF: [...lhfSignals.values()].sort((a, b) => b.score - a.score).slice(0, 3).map(s => ({
      symbol: s.symbol, strategy: s.strategy,
      title: s.title, score: Math.round(s.score * 100) + '%',
      reason: s.simpleReason,
    })),
    recentDigits: Object.fromEntries(
      [...recentDigits.entries()].map(([sym, digs]) => [sym, digs.slice(-20).join(',')])
    ),
    botSession: botStatus?.session ?? null,
  }), [signals, lhfSignals, recentDigits, account, watchedSymbols, botStatus]);

  const saveCurrentSession = useCallback((msgs: Msg[]) => {
    const userMsgs = msgs.filter(m => m.role === 'user');
    if (userMsgs.length === 0) return;
    const session: Session = {
      id: sessionIdRef.current,
      ts: Date.now(),
      preview: userMsgs[userMsgs.length - 1].text.slice(0, 60),
      messages: msgs,
    };
    const existing = loadSessions();
    const idx = existing.findIndex(s => s.id === session.id);
    if (idx >= 0) existing[idx] = session;
    else existing.unshift(session);
    saveSessions(existing);
    setSessions(existing.slice(0, MAX_SESSIONS));
  }, []);

  const send = async (override?: string) => {
    const msg = (override ?? input).trim();
    if (!msg || loading) return;
    setInput('');
    const newMsg: Msg = { role: 'user', text: msg, ts: Date.now() };
    const nextMsgs = [...messages, newMsg];
    setMessages(nextMsgs);
    setLoading(true);

    const apiKey = localStorage.getItem('bm25-ai-key') || undefined;

    try {
      const res = await fetch(`${SERVER}/api/ai-chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg, context: buildContext(), apiKey }),
      });
      const data = await res.json();
      const reply = data.reply ?? `⚠️ ${data.error}`;
      const replyMsg: Msg = { role: 'assistant', text: reply, ts: Date.now() };
      const finalMsgs = [...nextMsgs, replyMsg];
      setMessages(finalMsgs);
      saveCurrentSession(finalMsgs);
    } catch {
      setMessages(prev => [...prev, { role: 'assistant', text: '⚠️ Could not reach the server.', ts: Date.now() }]);
    } finally {
      setLoading(false);
    }
  };

  const loadSession = (s: Session) => {
    sessionIdRef.current = s.id;
    setMessages(s.messages);
    setShowHistory(false);
  };

  const newSession = () => {
    sessionIdRef.current = String(Date.now());
    setMessages([{
      role: 'assistant', ts: Date.now(),
      text: "New session started. What would you like to analyze?",
    }]);
    setShowHistory(false);
  };

  return (
    <div style={{
      width: 300, flexShrink: 0, borderLeft: '1px solid var(--border)',
      display: 'flex', flexDirection: 'column', background: 'var(--bg)', overflow: 'hidden',
    }}>
      {/* Header */}
      <div style={{
        padding: '10px 12px', borderBottom: '1px solid var(--border)',
        display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0,
      }}>
        <span style={{ fontSize: 16 }}>🤖</span>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#fff' }}>AI Market Advisor</div>
          <div style={{ fontSize: 9, color: hasKey ? '#00d68f' : '#ffaa00', letterSpacing: '0.04em' }}>
            {hasKey ? '● Active · Claude Opus' : '● No API key — go to Settings'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          <button onClick={() => setShowHistory(v => !v)} style={{
            fontSize: 10, padding: '3px 7px', background: showHistory ? 'var(--surface-2)' : 'transparent',
            border: '1px solid var(--border)', borderRadius: 5, cursor: 'pointer', color: 'var(--text-muted)',
          }}>
            📂
          </button>
          <button onClick={newSession} style={{
            fontSize: 10, padding: '3px 7px', background: 'transparent',
            border: '1px solid var(--border)', borderRadius: 5, cursor: 'pointer', color: 'var(--text-muted)',
          }} title="New session">
            ✚
          </button>
        </div>
      </div>

      {/* No key banner */}
      {!hasKey && (
        <div style={{
          padding: '8px 12px', background: 'rgba(255,170,0,0.08)',
          borderBottom: '1px solid rgba(255,170,0,0.2)', fontSize: 11, color: '#ffaa00',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0,
        }}>
          <span>Add API key to activate AI</span>
          <Link href="/settings" style={{ color: '#00c8ff', fontWeight: 700, fontSize: 10, textDecoration: 'none' }}>
            Settings →
          </Link>
        </div>
      )}

      {/* History panel */}
      {showHistory && (
        <div style={{
          flex: 1, overflowY: 'auto', borderBottom: '1px solid var(--border)',
          background: 'var(--surface)', padding: 10,
        }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 8 }}>
            Conversation History
          </div>
          {sessions.length === 0 ? (
            <p style={{ fontSize: 11, color: 'var(--text-muted)' }}>No past sessions yet.</p>
          ) : (
            sessions.map(s => (
              <div key={s.id} onClick={() => loadSession(s)} style={{
                padding: '7px 9px', borderRadius: 7, cursor: 'pointer',
                border: '1px solid var(--border)', marginBottom: 6,
                background: sessionIdRef.current === s.id ? 'var(--surface-2)' : 'transparent',
              }}
              onMouseEnter={e => { e.currentTarget.style.background = 'var(--surface-2)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = sessionIdRef.current === s.id ? 'var(--surface-2)' : 'transparent'; }}>
                <div style={{ fontSize: 11, color: '#fff', marginBottom: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {s.preview || 'Session'}
                </div>
                <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>
                  {new Date(s.ts).toLocaleString()} · {s.messages.filter(m => m.role === 'user').length} questions
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Messages */}
      {!showHistory && (
        <div ref={scrollRef} style={{
          flex: 1, overflowY: 'auto', padding: 10,
          display: 'flex', flexDirection: 'column', gap: 8,
        }}>
          {messages.map((m, i) => (
            <div key={i} style={{
              alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
              maxWidth: '93%',
              background: m.role === 'user' ? 'rgba(0,200,255,0.1)' : 'var(--surface)',
              border: `1px solid ${m.role === 'user' ? 'rgba(0,200,255,0.2)' : 'var(--border)'}`,
              borderRadius: m.role === 'user' ? '12px 12px 2px 12px' : '2px 12px 12px 12px',
              padding: '8px 10px', fontSize: 11.5, color: '#e2e8f0',
              lineHeight: 1.6, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
            }}>
              {m.text}
            </div>
          ))}
          {loading && (
            <div style={{
              alignSelf: 'flex-start', background: 'var(--surface)',
              border: '1px solid var(--border)', borderRadius: '2px 12px 12px 12px',
              padding: '10px 16px', fontSize: 18, letterSpacing: 6, color: 'var(--text-muted)',
            }}>• • •</div>
          )}
        </div>
      )}

      {/* Quick questions */}
      <div style={{
        padding: '6px 10px', borderTop: '1px solid var(--border)',
        display: 'flex', flexWrap: 'wrap', gap: 4, flexShrink: 0,
      }}>
        {QUICK_QUESTIONS.map(q => (
          <button key={q} onClick={() => send(q)} disabled={loading || !hasKey} style={{
            fontSize: 9.5, padding: '3px 8px',
            background: 'var(--surface-2)', border: '1px solid var(--border)',
            borderRadius: 10, cursor: loading || !hasKey ? 'not-allowed' : 'pointer',
            color: 'var(--text-muted)', transition: 'all 0.15s',
            opacity: !hasKey ? 0.4 : 1,
          }}
          onMouseEnter={e => { if (hasKey) { e.currentTarget.style.color = '#fff'; e.currentTarget.style.borderColor = 'rgba(0,200,255,0.3)'; } }}
          onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-muted)'; e.currentTarget.style.borderColor = 'var(--border)'; }}>
            {q}
          </button>
        ))}
      </div>

      {/* Input */}
      <div style={{
        padding: '8px 10px', borderTop: '1px solid var(--border)',
        display: 'flex', gap: 6, flexShrink: 0,
      }}>
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && !e.shiftKey && send()}
          placeholder={hasKey ? 'Ask anything…' : 'Add API key in Settings first'}
          disabled={!hasKey}
          style={{
            flex: 1, padding: '7px 10px', background: 'var(--surface-2)',
            border: '1px solid var(--border)', borderRadius: 8,
            color: '#fff', fontSize: 11.5, outline: 'none',
            opacity: !hasKey ? 0.5 : 1,
          }}
        />
        <button onClick={() => send()} disabled={loading || !input.trim() || !hasKey} style={{
          padding: '7px 12px', background: 'rgba(0,200,255,0.12)',
          border: '1px solid rgba(0,200,255,0.3)', borderRadius: 8,
          cursor: 'pointer', fontSize: 14, fontWeight: 800, color: '#00c8ff',
          opacity: loading || !input.trim() || !hasKey ? 0.3 : 1, transition: 'opacity 0.2s',
        }}>→</button>
      </div>
    </div>
  );
}
