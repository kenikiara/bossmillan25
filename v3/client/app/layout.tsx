import type { Metadata } from 'next';
import './globals.css';
import { ScannerProvider } from '@/lib/scannerContext';

export const metadata: Metadata = {
  title: 'BossMillan25 — Deriv Signal Scanner',
  description: 'Real-time digit signal scanner for Deriv synthetic indices',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ height: '100vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <ScannerProvider>
          {children}
        </ScannerProvider>
      </body>
    </html>
  );
}
