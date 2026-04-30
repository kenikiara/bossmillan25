'use client';

import { useState } from 'react';
import SignalFeed from './SignalFeed';
import CopyTrading from './CopyTrading';
import ProfitabilityChart from './ProfitabilityChart';

const TABS = [
  { id: 'signals',       label: '📊 Signals'       },
  { id: 'copy',          label: '📋 Copy Trading'   },
  { id: 'profitability', label: '📈 Profitability'  },
] as const;

type TabId = typeof TABS[number]['id'];

export default function CenterPanel() {
  const [tab, setTab] = useState<TabId>('signals');

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Tab bar */}
      <div style={{
        display: 'flex', borderBottom: '1px solid var(--border)',
        background: 'var(--surface)', flexShrink: 0,
      }}>
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            style={{
              padding: '10px 18px',
              background: 'transparent', border: 'none',
              borderBottom: `2px solid ${tab === t.id ? 'var(--cyan)' : 'transparent'}`,
              cursor: 'pointer',
              fontSize: 12, fontWeight: tab === t.id ? 700 : 500,
              color: tab === t.id ? '#fff' : 'var(--text-muted)',
              transition: 'all 0.15s',
              marginBottom: -1,
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Content area */}
      <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {tab === 'signals'       && <SignalFeed />}
        {tab === 'copy'          && <CopyTrading />}
        {tab === 'profitability' && <ProfitabilityChart />}
      </div>
    </div>
  );
}
