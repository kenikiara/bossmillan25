// Command registry for the Ctrl+K palette.
//
// buildCommands() takes the live deps (router, scanner context, etc.) and
// returns the current set of commands. Some commands change availability
// based on state (e.g. "Stop bot" only shows when the bot is running).

import type { useRouter } from 'next/navigation';
import type { ScannerContextValue } from './scannerContext';
import type { DashboardTab, PlanMode } from './preferences';
import { INSTRUMENTS } from './instruments';

export interface Command {
  id: string;
  label: string;
  hint?: string;
  group: 'Navigate' | 'Bot' | 'Tabs' | 'Watchlist' | 'Trade' | 'Other';
  keywords?: string[];
  action: () => void | Promise<void>;
  enabled?: boolean;
}

interface BuildDeps {
  router: ReturnType<typeof useRouter>;
  scanner: ScannerContextValue;
  closePalette: () => void;
}

export function buildCommands({ router, scanner, closePalette }: BuildDeps): Command[] {
  const cmds: Command[] = [];

  // ── Navigate ─────────────────────────────────────────────────────────────
  const nav = (id: string, label: string, href: string, hint?: string) => ({
    id, label, hint, group: 'Navigate' as const,
    action: () => { router.push(href); closePalette(); },
  });
  cmds.push(
    nav('go-dashboard',     'Go to Dashboard',      '/dashboard',     'Live signals + bot controls'),
    nav('go-history',       'Go to History',        '/history',       'Trades + calibration chart'),
    nav('go-auto',          'Go to Auto-Trading',   '/auto-trading'),
    nav('go-copy',          'Go to Copy Traders',   '/copy-traders',  'Mirror another trader’s positions'),
    nav('go-settings',      'Go to Settings',       '/settings'),
    nav('go-home',          'Go to Home',           '/'),
  );

  // ── Tabs (only meaningful from /dashboard) ───────────────────────────────
  const setTab = (tab: DashboardTab) => () => {
    window.dispatchEvent(new CustomEvent<DashboardTab>('bm25:setTab', { detail: tab }));
    if (window.location.pathname !== '/dashboard') router.push('/dashboard');
    closePalette();
  };
  cmds.push(
    { id: 'tab-signals',     label: 'Show Digit Signals',  group: 'Tabs', action: setTab('signals'),       keywords: ['matches','differs','over','under'] },
    { id: 'tab-multipliers',  label: 'Show Multipliers',    group: 'Tabs', action: setTab('multipliers'),  keywords: ['mult','multup','multdown'] },
    { id: 'tab-accumulators', label: 'Show Accumulators',   group: 'Tabs', action: setTab('accumulators'), keywords: ['accu','quiet','range','growth'] },
    { id: 'tab-evenodd',      label: 'Show Even/Odd Scanner', group: 'Tabs', action: setTab('evenodd'),          keywords: ['even','odd','parity','eo','scanner'] },
    { id: 'tab-smartanalyzer', label: 'Show Smart Analyzer',  group: 'Tabs', action: setTab('smartanalyzer'),   keywords: ['smart','analyze','signal','provider','terminal','matrix'] },
    { id: 'tab-copy',         label: 'Show Copy Trading',   group: 'Tabs', action: setTab('copy') },
    { id: 'tab-profit',      label: 'Show Profitability',  group: 'Tabs', action: setTab('profitability'), keywords: ['pnl','equity','sharpe'] },
  );

  // ── Bot ──────────────────────────────────────────────────────────────────
  const bot = scanner.botStatus;
  const botRunning = bot?.running ?? false;
  const startMode = (mode: PlanMode, label: string, hint: string) => ({
    id: `start-${mode}`, label, hint, group: 'Bot' as const, enabled: !botRunning,
    keywords: ['start','run','bot',mode],
    action: async () => {
      const cfg = bot?.config;
      await scanner.startBot({
        mode,
        stake: cfg?.stake ?? 1,
        maxRuns: cfg?.maxRuns ?? 10,
        stopLoss: cfg?.stopLoss ?? 0,
        takeProfit: cfg?.takeProfit ?? 0,
        minScore: cfg?.minScore ?? 0.7,
        consecutiveLossLimit: cfg?.consecutiveLossLimit ?? 3,
        strategies: cfg?.strategies ?? ['MATCHES','DIFFERS','OVER','UNDER'],
      });
      closePalette();
    },
  });
  cmds.push(
    startMode('planA',  'Start Bot — Plan A',  'Half-Kelly · 58% gate · 3 trades · 5% daily loss cap'),
    startMode('planB',  'Start Bot — Plan B',  '3-layer filter · 65% gate · 1 trade · 5-min hold'),
    startMode('manual', 'Start Bot — Manual',  'Fixed stake, no edge gating'),
    {
      id: 'stop-bot',
      label: 'Stop Bot',
      hint: bot?.session ? `Runs: ${bot.session.runs} · P&L: ${bot.session.pnl.toFixed(2)}` : undefined,
      group: 'Bot',
      enabled: botRunning,
      action: async () => { await scanner.stopBot(); closePalette(); },
    },
  );

  // ── Watchlist ────────────────────────────────────────────────────────────
  for (const inst of INSTRUMENTS) {
    const watched = scanner.watchedSymbols.has(inst.id);
    cmds.push({
      id: `watch-${inst.id}`,
      label: watched ? `Unwatch ${inst.name}` : `Watch ${inst.name}`,
      hint: inst.shortName,
      group: 'Watchlist',
      keywords: [inst.shortName, inst.id, inst.group],
      action: async () => {
        if (watched) await scanner.unwatchSymbol(inst.id);
        else         await scanner.watchSymbol(inst.id);
        closePalette();
      },
    });
  }

  // ── Other ────────────────────────────────────────────────────────────────
  cmds.push(
    {
      id: 'disconnect',
      label: 'Disconnect Deriv account',
      group: 'Other',
      enabled: scanner.derivConnected,
      action: async () => { await scanner.disconnectDeriv(); closePalette(); },
    },
  );

  return cmds.filter(c => c.enabled !== false);
}

// Lightweight fuzzy filter — substring match on label, hint, keywords.
// Ranks earlier-position matches higher; otherwise alphabetical within group.
export function filterCommands(cmds: Command[], query: string): Command[] {
  const q = query.trim().toLowerCase();
  if (!q) return cmds;

  type Scored = { cmd: Command; score: number };
  const scored: Scored[] = [];
  for (const cmd of cmds) {
    const haystack = [
      cmd.label,
      cmd.hint || '',
      ...(cmd.keywords || []),
      cmd.group,
    ].join(' ').toLowerCase();

    const idx = haystack.indexOf(q);
    if (idx === -1) continue;
    // Prefer label hits over keyword hits, prefer earlier positions
    const labelIdx = cmd.label.toLowerCase().indexOf(q);
    const score = labelIdx >= 0 ? 1000 - labelIdx : 500 - idx;
    scored.push({ cmd, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.map(s => s.cmd);
}
