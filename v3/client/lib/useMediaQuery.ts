'use client';

import { useEffect, useState } from 'react';

// Tiny media-query hook. Returns true when the query matches; updates on resize.
// Default `false` on first render (SSR-safe), then snaps to actual value on mount.
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia(query);
    const update = () => setMatches(mql.matches);
    update();
    if (mql.addEventListener) {
      mql.addEventListener('change', update);
      return () => mql.removeEventListener('change', update);
    } else {
      // Safari < 14 fallback
      mql.addListener(update);
      return () => mql.removeListener(update);
    }
  }, [query]);

  return matches;
}

// Named breakpoints — the rest of the app reads these instead of raw queries
// so the values stay consistent.
export const BREAKPOINTS = {
  // Drop the right-side risk-calculator panel below this
  riskPanelMin: '(min-width: 1280px)',
  // Drop the LowHangingFruit panel below this — it's the second to go
  lhfPanelMin:  '(min-width: 1024px)',
  // Drop the left InstrumentSidebar below this; show drawer toggle instead
  sidebarMin:   '(min-width: 768px)',
  // Hide nav links and show hamburger below this
  navMin:       '(min-width: 768px)',
};
