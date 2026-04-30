'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useScanner } from '@/lib/scannerContext';

const NAV = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/auto-trading', label: 'Auto-Trading' },
  { href: '/history', label: 'History' },
  { href: '/settings', label: 'Settings' },
];

export default function Header() {
  const pathname = usePathname();
  const { serverConnected, derivConnected, account, watchedSymbols, signals } = useScanner();

  return (
    <header style={{
      height: 52,
      flexShrink: 0,
      borderBottom: '1px solid var(--border)',
      background: 'var(--surface)',
      display: 'flex',
      alignItems: 'center',
      padding: '0 20px',
      gap: 24,
    }}>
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

      {/* Nav */}
      <nav style={{ display: 'flex', gap: 2, flex: 1 }}>
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} style={{
            padding: '5px 12px',
            borderRadius: 7,
            fontSize: 13,
            fontWeight: 500,
            textDecoration: 'none',
            color: pathname === n.href ? '#fff' : 'var(--text-muted)',
            background: pathname === n.href ? 'var(--surface-3)' : 'transparent',
            transition: 'all 0.15s',
          }}>
            {n.label}
          </Link>
        ))}
      </nav>

      {/* Right side stats */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 12 }}>
        {derivConnected && watchedSymbols.size > 0 && (
          <>
            <span style={{ color: 'var(--text-muted)' }}>
              <span style={{ color: 'var(--cyan)', fontWeight: 600 }}>{watchedSymbols.size}</span> watching
            </span>
            <span style={{ color: 'var(--text-muted)' }}>
              <span style={{ color: 'var(--green)', fontWeight: 600 }}>{signals.size}</span> signals
            </span>
          </>
        )}

        {/* Server dot */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span className={serverConnected ? 'dot-live' : ''} style={{
            width: 6, height: 6, borderRadius: '50%',
            background: serverConnected ? 'var(--green)' : '#ff4757',
            display: 'block',
          }} />
          <span style={{ color: 'var(--text-muted)' }}>Server</span>
        </div>

        {/* Account pill */}
        {derivConnected && account ? (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 6,
            background: 'rgba(0,214,143,0.08)',
            border: '1px solid rgba(0,214,143,0.2)',
            borderRadius: 20, padding: '4px 10px',
          }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--green)', display: 'block' }} />
            <span style={{ color: 'var(--green)', fontWeight: 600, fontSize: 12 }}>{account.loginid}</span>
          </div>
        ) : (
          <Link href="/settings" style={{
            background: 'rgba(0,200,255,0.1)',
            border: '1px solid rgba(0,200,255,0.25)',
            borderRadius: 20, padding: '4px 12px',
            color: 'var(--cyan)', fontSize: 12, fontWeight: 600,
            textDecoration: 'none',
          }}>
            Connect Deriv
          </Link>
        )}
      </div>
    </header>
  );
}
