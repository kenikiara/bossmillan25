'use client';

import { useEffect, useState } from 'react';
import SignalFeed from './SignalFeed';
import CopyTrading from './CopyTrading';
import ProfitabilityChart from './ProfitabilityChart';
import MultiplierPanel from './MultiplierPanel';
import AccumulatorPanel from './AccumulatorPanel';
import EvenOddScanner from './EvenOddScanner';
import SmartAnalyzer from './SmartAnalyzer';
import { usePreferences } from '@/lib/preferences';

const TABS = [
  { id: 'signals',       label: '📊 Digit Signals'  },
  { id: 'multipliers',   label: '⚡ Multipliers'    },
  { id: 'accumulators',  label: '🌱 Accumulators'   },
  { id: 'evenodd',       label: '⚖️ Even/Odd'       },
  { id: 'smartanalyzer', label: '🧠 Smart Analyzer' },
  { id: 'copy',          label: '📋 Copy Trading'   },
  { id: 'profitability', label: '📈 Profitability'  },
] as const;

type TabId = typeof TABS[number]['id'];

export default function CenterPanel() {
  const { prefs, setPref } = usePreferences();
  const [tab, setTabState] = useState<TabId>(prefs.lastTab);

  // Persist tab changes so they survive reloads
  const setTab = (next: TabId) => {
    setTabState(next);
    setPref('lastTab', next);
  };

  // Listen for cross-component "switch tab" events (used by command palette)
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<TabId>).detail;
      if (detail && TABS.some(t => t.id === detail)) setTab(detail);
    };
    window.addEventListener('bm25:setTab', handler);
    return () => window.removeEventListener('bm25:setTab', handler);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Tab bar — horizontally scrollable on narrow viewports */}
      <div style={{
        display: 'flex',
        borderBottom: '1px solid var(--border)',
        background: 'var(--surface)',
        flexShrink: 0,
        overflowX: 'auto',
        scrollbarWidth: 'none',     // Firefox
      }}
      className="tab-bar-no-scrollbar"
      >
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            style={{
              padding: '10px 16px',
              background: 'transparent', border: 'none',
              borderBottom: `2px solid ${tab === t.id ? 'var(--cyan)' : 'transparent'}`,
              cursor: 'pointer',
              fontSize: 12, fontWeight: tab === t.id ? 700 : 500,
              color: tab === t.id ? '#fff' : 'var(--text-muted)',
              transition: 'all 0.15s',
              marginBottom: -1,
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Content area */}
      <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {tab === 'signals'       && <SignalFeed />}
        {tab === 'multipliers'   && <MultiplierPanel />}
        {tab === 'accumulators'  && <AccumulatorPanel />}
        {tab === 'evenodd'       && <EvenOddScanner />}
        {tab === 'smartanalyzer' && <SmartAnalyzer />}
        {tab === 'copy'          && <CopyTrading />}
        {tab === 'profitability' && <ProfitabilityChart />}
      </div>
    </div>
  );
}
