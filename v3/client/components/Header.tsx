'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useScanner } from '@/lib/scannerContext';
import { useMediaQuery, BREAKPOINTS } from '@/lib/useMediaQuery';
import { usePreferences } from '@/lib/preferences';
import AlertSettings from './AlertSettings';

const NAV = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/auto-trading', label: 'Auto-Trading' },
  { href: '/copy-traders', label: 'Copy Traders' },
  { href: '/history', label: 'History' },
  { href: '/settings', label: 'Settings' },
];

export default function Header() {
  const pathname = usePathname();
  const { serverConnected, derivConnected, account, watchedSymbols, signals } = useScanner();
  const { prefs } = usePreferences();
  const showFullNav = useMediaQuery(BREAKPOINTS.navMin);
  const [menuOpen, setMenuOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const bellRef = useRef<HTMLButtonElement>(null);
  const [bellRect, setBellRect] = useState<DOMRect | null>(null);
  const alertsActive = prefs.notifySoundEnabled || prefs.notifyDesktopEnabled;

  // Close mobile menu on route change
  useEffect(() => { setMenuOpen(false); }, [pathname]);

  return (
    <header style={{
      height: 52, flexShrink: 0,
      borderBottom: '1px solid var(--border)',
      background: 'var(--surface)',
      display: 'flex', alignItems: 'center',
      padding: '0 14px', gap: 14,
      position: 'relative',
    }}>
      {/* Hamburger (mobile only) */}
      {!showFullNav && (
        <button
          onClick={() => setMenuOpen(o => !o)}
          aria-label="Toggle navigation menu"
          style={{
            background: 'transparent', border: 'none', cursor: 'pointer',
            color: '#fff', padding: 6, display: 'flex', alignItems: 'center',
          }}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
            <path d={menuOpen
              ? 'M5 5L15 15M15 5L5 15'
              : 'M3 6H17M3 10H17M3 14H17'}
              stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
        </button>
      )}

      {/* Logo */}
      <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}>
        <div style={{
          width: 28, height: 28, borderRadius: 8,
          background: 'linear-gradient(135deg, #00c8ff, #4f8ef7)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 13, fontWeight: 800, color: '#fff',
        }}>B</div>
        <span style={{ fontWeight: 700, fontSize: 15, color: '#fff', letterSpacing: '-0.3px' }}>
          BossMillan<span style={{ color: 'var(--cyan)' }}>25</span>
        </span>
      </Link>

      {/* Desktop nav */}
      {showFullNav && (
        <nav style={{ display: 'flex', gap: 2, flex: 1, marginLeft: 10 }}>
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} style={{
              padding: '5px 12px', borderRadius: 7,
              fontSize: 13, fontWeight: 500, textDecoration: 'none',
              color: pathname === n.href ? '#fff' : 'var(--text-muted)',
              background: pathname === n.href ? 'var(--surface-3)' : 'transparent',
              transition: 'all 0.15s',
            }}>
              {n.label}
            </Link>
          ))}
        </nav>
      )}

      {/* Mobile dropdown menu */}
      {!showFullNav && menuOpen && (
        <nav style={{
          position: 'absolute', top: 52, left: 0, right: 0,
          background: 'var(--surface)', borderBottom: '1px solid var(--border)',
          display: 'flex', flexDirection: 'column',
          padding: 8, gap: 2,
          zIndex: 60,
          boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
        }}>
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} style={{
              padding: '10px 14px', borderRadius: 7,
              fontSize: 14, fontWeight: 500, textDecoration: 'none',
              color: pathname === n.href ? '#fff' : 'var(--text-muted)',
              background: pathname === n.href ? 'var(--surface-3)' : 'transparent',
            }}>
              {n.label}
            </Link>
          ))}
        </nav>
      )}

      {/* Right side stats — collapses gracefully on narrow screens */}
      <div style={{
        marginLeft: showFullNav ? 0 : 'auto',
        display: 'flex', alignItems: 'center', gap: showFullNav ? 16 : 8, fontSize: 12,
      }}>
        {showFullNav && derivConnected && watchedSymbols.size > 0 && (
          <>
            <span style={{ color: 'var(--text-muted)' }}>
              <span style={{ color: 'var(--cyan)', fontWeight: 600 }}>{watchedSymbols.size}</span> watching
            </span>
            <span style={{ color: 'var(--text-muted)' }}>
              <span style={{ color: 'var(--green)', fontWeight: 600 }}>{signals.size}</span> signals
            </span>
          </>
        )}

        {/* Bell — alert settings */}
        <button
          ref={bellRef}
          onClick={() => {
            setBellRect(bellRef.current?.getBoundingClientRect() ?? null);
            setAlertsOpen(o => !o);
          }}
          aria-label="Alert settings"
          title={alertsActive ? 'Alerts on' : 'Alerts off'}
          style={{
            position: 'relative',
            background: 'transparent', border: 'none',
            padding: 4, cursor: 'pointer',
            color: alertsActive ? 'var(--cyan)' : 'var(--text-muted)',
            display: 'flex', alignItems: 'center',
          }}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path d="M8 1.5a3.5 3.5 0 0 0-3.5 3.5v2.6c0 .5-.2 1-.6 1.4L3 10h10l-.9-.9c-.4-.4-.6-.9-.6-1.4V5A3.5 3.5 0 0 0 8 1.5z"
              stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
            <path d="M6.5 12a1.5 1.5 0 0 0 3 0" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            {alertsActive && (
              <circle cx="13" cy="3" r="2.2" fill="var(--cyan)" stroke="var(--surface)" strokeWidth="1" />
            )}
          </svg>
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span className={serverConnected ? 'dot-live' : ''} style={{
            width: 6, height: 6, borderRadius: '50%',
            background: serverConnected ? 'var(--green)' : '#ff4757',
            display: 'block',
          }} />
          {showFullNav && <span style={{ color: 'var(--text-muted)' }}>Server</span>}
        </div>

        {derivConnected && account ? (
          <Link href="/settings" style={{ textDecoration: 'none' }}>
            <div style={{
              display: 'flex', alignItems: 'center', gap: 7,
              background: 'rgba(0,214,143,0.08)',
              border: '1px solid rgba(0,214,143,0.2)',
              borderRadius: 20, padding: '4px 12px',
              cursor: 'pointer',
            }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--green)', flexShrink: 0, display: 'block' }} />
              <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.2 }}>
                {account.fullname && (
                  <span style={{ color: '#fff', fontWeight: 600, fontSize: 11 }}>
                    {account.fullname.split(' ')[0]}
                  </span>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ color: 'var(--green)', fontWeight: 600, fontSize: 11 }}>
                    {account.currency} {account.balance?.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  {showFullNav && (
                    <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>· {account.loginid}</span>
                  )}
                </div>
              </div>
            </div>
          </Link>
        ) : (
          <Link href="/settings" style={{
            background: 'rgba(0,200,255,0.1)',
            border: '1px solid rgba(0,200,255,0.25)',
            borderRadius: 20, padding: '4px 12px',
            color: 'var(--cyan)', fontSize: 12, fontWeight: 600,
            textDecoration: 'none',
          }}>
            Connect
          </Link>
        )}
      </div>

      <AlertSettings
        open={alertsOpen}
        onClose={() => setAlertsOpen(false)}
        anchorRect={bellRect}
      />
    </header>
  );
}
