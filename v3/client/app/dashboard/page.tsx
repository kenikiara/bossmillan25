'use client';

import { useState } from 'react';
import Header from '@/components/Header';
import InstrumentSidebar from '@/components/InstrumentSidebar';
import CenterPanel from '@/components/CenterPanel';
import BotControls from '@/components/BotControls';
import LowHangingFruit from '@/components/LowHangingFruit';
import RiskCalculator from '@/components/RiskCalculator';
import Drawer from '@/components/Drawer';
import { useMediaQuery, BREAKPOINTS } from '@/lib/useMediaQuery';

export default function DashboardPage() {
  // Inline rendering on wide screens; drawer rendering on narrow.
  const inlineSidebar = useMediaQuery(BREAKPOINTS.sidebarMin);     // ≥768
  const inlineLhf     = useMediaQuery(BREAKPOINTS.lhfPanelMin);    // ≥1024
  const inlineRisk    = useMediaQuery(BREAKPOINTS.riskPanelMin);   // ≥1280

  const [openSidebar, setOpenSidebar] = useState(false);
  const [openLhf,     setOpenLhf]     = useState(false);
  const [openRisk,    setOpenRisk]    = useState(false);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      <Header />

      {/* Mobile/medium-width panel toggle bar — only shows toggles for panels
          that are currently NOT inline. Stays out of the way on wide screens. */}
      {(!inlineSidebar || !inlineLhf || !inlineRisk) && (
        <div style={{
          flexShrink: 0,
          display: 'flex', gap: 6,
          padding: '6px 10px',
          background: 'var(--surface)',
          borderBottom: '1px solid var(--border)',
          overflowX: 'auto',
        }}>
          {!inlineSidebar && (
            <ToggleButton label="Instruments" icon="📊" onClick={() => setOpenSidebar(true)} />
          )}
          {!inlineLhf && (
            <ToggleButton label="Top signals" icon="🎯" onClick={() => setOpenLhf(true)} />
          )}
          {!inlineRisk && (
            <ToggleButton label="Risk" icon="🛡" onClick={() => setOpenRisk(true)} />
          )}
        </div>
      )}

      <div style={{ display: 'flex', flex: 1, overflow: 'hidden', minWidth: 0 }}>
        {inlineSidebar && <InstrumentSidebar />}

        <div style={{
          display: 'flex', flexDirection: 'column',
          flex: 1, minWidth: 0, overflow: 'hidden',
        }}>
          <BotControls />
          <CenterPanel />
        </div>

        {inlineLhf  && <LowHangingFruit />}
        {inlineRisk && <RiskCalculator />}
      </div>

      {/* Drawers — only rendered when their breakpoint is below threshold */}
      {!inlineSidebar && (
        <Drawer open={openSidebar} onClose={() => setOpenSidebar(false)} side="left" width={260}>
          <InstrumentSidebar />
        </Drawer>
      )}
      {!inlineLhf && (
        <Drawer open={openLhf} onClose={() => setOpenLhf(false)} side="right" width={340}>
          <LowHangingFruit />
        </Drawer>
      )}
      {!inlineRisk && (
        <Drawer open={openRisk} onClose={() => setOpenRisk(false)} side="right" width={320}>
          <RiskCalculator />
        </Drawer>
      )}
    </div>
  );
}

function ToggleButton({ label, icon, onClick }: { label: string; icon: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        display: 'flex', alignItems: 'center', gap: 6,
        background: 'var(--surface-2)',
        border: '1px solid var(--border)',
        borderRadius: 8,
        padding: '5px 10px',
        fontSize: 12, fontWeight: 500, color: 'var(--text)',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      }}
    >
      <span aria-hidden>{icon}</span>
      <span>{label}</span>
    </button>
  );
}
