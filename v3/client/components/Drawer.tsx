'use client';

import { useEffect } from 'react';

// Generic slide-in drawer. Used for the left/right sidebars on narrow screens.
// On wide screens the dashboard renders sidebars inline; the Drawer is only
// mounted when the breakpoint hides the inline rendering.
export default function Drawer({
  open,
  onClose,
  side,
  width = 320,
  children,
}: {
  open: boolean;
  onClose: () => void;
  side: 'left' | 'right';
  width?: number;
  children: React.ReactNode;
}) {
  // Esc to close
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Lock body scroll while open
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{
          position: 'fixed', inset: 0, zIndex: 80,
          background: 'rgba(0,0,0,0.55)',
          opacity: open ? 1 : 0,
          pointerEvents: open ? 'auto' : 'none',
          transition: 'opacity 0.2s',
        }}
      />
      {/* Drawer panel */}
      <aside
        style={{
          position: 'fixed', top: 0, bottom: 0,
          [side]: 0,
          width: `min(${width}px, 88vw)`,
          background: 'var(--surface)',
          borderRight: side === 'left'  ? '1px solid var(--border)' : undefined,
          borderLeft:  side === 'right' ? '1px solid var(--border)' : undefined,
          zIndex: 90,
          transform: open
            ? 'translateX(0)'
            : `translateX(${side === 'left' ? '-100%' : '100%'})`,
          transition: 'transform 0.22s ease',
          display: 'flex', flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {children}
      </aside>
    </>
  );
}
