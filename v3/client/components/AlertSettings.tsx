'use client';

import { useEffect, useRef, useState } from 'react';
import { usePreferences } from '@/lib/preferences';
import {
  getNotificationPermission, requestNotificationPermission,
  playSignalTone,
} from '@/lib/notifications';

// Compact popover with notification toggles. Anchored under the bell button
// in the header. Closes on outside-click and on Escape.
export default function AlertSettings({ open, onClose, anchorRect }: {
  open: boolean;
  onClose: () => void;
  anchorRect: DOMRect | null;
}) {
  const { prefs, setPref } = usePreferences();
  const [perm, setPerm] = useState<string>('default');
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setPerm(getNotificationPermission());
    const onClick = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    setTimeout(() => document.addEventListener('mousedown', onClick), 0);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const top = (anchorRect?.bottom ?? 52) + 6;
  const right = typeof window !== 'undefined'
    ? window.innerWidth - (anchorRect?.right ?? window.innerWidth) - 4
    : 12;

  const handleEnableDesktop = async (next: boolean) => {
    if (next) {
      const result = await requestNotificationPermission();
      setPerm(result);
      if (result === 'granted') setPref('notifyDesktopEnabled', true);
    } else {
      setPref('notifyDesktopEnabled', false);
    }
  };

  return (
    <div
      ref={popRef}
      style={{
        position: 'fixed', top, right,
        width: 'min(320px, calc(100vw - 24px))',
        background: 'var(--surface)',
        border: '1px solid var(--border-2)',
        borderRadius: 12,
        boxShadow: '0 10px 40px rgba(0,0,0,0.5)',
        zIndex: 200,
        padding: 14,
      }}
    >
      <div style={{
        fontSize: 9, fontWeight: 700, letterSpacing: '0.1em',
        color: 'var(--text-muted)', textTransform: 'uppercase',
        marginBottom: 12,
      }}>
        Signal alerts
      </div>

      <Toggle
        label="Sound"
        sub="Two-note ping when a signal clears the threshold"
        checked={prefs.notifySoundEnabled}
        onChange={(v) => {
          setPref('notifySoundEnabled', v);
          if (v) playSignalTone('high');  // preview
        }}
      />

      <Toggle
        label="Desktop notifications"
        sub={
          perm === 'denied'
            ? 'Blocked in this browser. Allow in browser site settings to enable.'
            : perm === 'unsupported'
            ? 'Not supported in this browser.'
            : 'Browser-level popup when a signal clears the threshold'
        }
        disabled={perm === 'denied' || perm === 'unsupported'}
        checked={prefs.notifyDesktopEnabled}
        onChange={handleEnableDesktop}
      />

      <Divider />

      <Slider
        label="Min calibrated win rate"
        value={prefs.notifyMinWinRate}
        min={0.50} max={0.95} step={0.01}
        onChange={(v) => setPref('notifyMinWinRate', v)}
        format={(v) => `${Math.round(v * 100)}%`}
        sub={`Signals below this are silent. Digit break-even ≈ 51%, multiplier varies by R:R.`}
      />

      <Divider />

      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 6 }}>Per-product</div>
      <Toggle compact label="Digit signals"  checked={prefs.notifyDigits}       onChange={(v) => setPref('notifyDigits', v)} />
      <Toggle compact label="Multipliers"     checked={prefs.notifyMultipliers}  onChange={(v) => setPref('notifyMultipliers', v)} />
      <Toggle compact label="Accumulators"    checked={prefs.notifyAccumulators} onChange={(v) => setPref('notifyAccumulators', v)} />
    </div>
  );
}

// ── Building blocks ──────────────────────────────────────────────────────────

function Toggle({ label, sub, checked, onChange, disabled, compact }: {
  label: string; sub?: string; checked: boolean;
  onChange: (v: boolean) => void; disabled?: boolean; compact?: boolean;
}) {
  return (
    <div style={{
      display: 'flex', alignItems: compact ? 'center' : 'flex-start',
      gap: 10, padding: compact ? '6px 0' : '8px 0',
      opacity: disabled ? 0.5 : 1,
    }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: '#fff' }}>{label}</div>
        {sub && <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.4 }}>{sub}</div>}
      </div>
      <Switch checked={checked} onChange={onChange} disabled={disabled} />
    </div>
  );
}

function Switch({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      style={{
        position: 'relative', width: 32, height: 18, borderRadius: 9,
        background: checked ? 'var(--cyan)' : 'var(--surface-3)',
        border: `1px solid ${checked ? 'var(--cyan)' : 'var(--border-2)'}`,
        cursor: disabled ? 'not-allowed' : 'pointer',
        transition: 'background 0.15s, border-color 0.15s',
        flexShrink: 0,
      }}
    >
      <span style={{
        position: 'absolute', top: 1, left: checked ? 15 : 1,
        width: 14, height: 14, borderRadius: '50%',
        background: '#fff',
        transition: 'left 0.15s',
      }} />
    </button>
  );
}

function Slider({ label, value, min, max, step, onChange, format, sub }: {
  label: string; value: number; min: number; max: number; step: number;
  onChange: (v: number) => void; format: (v: number) => string; sub?: string;
}) {
  return (
    <div style={{ padding: '6px 0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: '#fff' }}>{label}</span>
        <span style={{ fontSize: 12, color: 'var(--cyan)', fontFamily: 'monospace', fontWeight: 700 }}>{format(value)}</span>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ width: '100%', accentColor: 'var(--cyan)' }}
      />
      {sub && <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4, lineHeight: 1.4 }}>{sub}</div>}
    </div>
  );
}

function Divider() {
  return <div style={{ height: 1, background: 'var(--border)', margin: '10px -14px' }} />;
}
