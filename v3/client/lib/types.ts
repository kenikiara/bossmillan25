export interface BreakdownItem {
  value: string | number;
  score: number;
  label: string;
}

export interface Signal {
  id: string;
  symbol: string;
  strategy: 'MATCHES' | 'DIFFERS' | 'OVER' | 'UNDER';
  digit?: number;
  barrier?: number;
  confidence: number;
  recommendedTicks: number;
  suggestedEntry: string;
  breakdown: Record<string, BreakdownItem>;
  timestamp: number;
  lockedUntil?: number;
  outcome?: SignalOutcome;
}

export interface SignalOutcome {
  won: boolean;
  actualDigit: number;
  resolvedAt: number;
}

export interface LHFSignal {
  id: string;
  symbol: string;
  strategy: 'MATCHES' | 'DIFFERS' | 'OVER' | 'UNDER';
  digit?: number;
  barrier?: number;
  title: string;
  simpleReason: string;
  statsLine: string;
  steps: string[];
  duration: number;
  score: number;
  streak?: number;
  overRate?: number;
  timestamp: number;
  outcome?: SignalOutcome;
}

export interface LiveTick {
  symbol: string;
  quote: number;
  digit: number;
  epoch: number;
}

export interface DerivAccount {
  loginid: string;
  balance: number;
  currency: string;
  fullname?: string;
  email?: string;
}

export interface TickEvent {
  symbol: string;
  tick: LiveTick;
  signals: Signal[];
  outcomes: Array<{ signalId: string; won: boolean; actualDigit: number }>;
  lhf: LHFSignal[];
  tickCount: number;
}

export interface Instrument {
  id: string;
  name: string;
  shortName: string;
  group: string;
}

export interface ScannerFilters {
  minConfidence: number;
  strategies: Set<Signal['strategy']>;
}

export interface BotConfig {
  stake: number;
  maxRuns: number;
  stopLoss: number;
  takeProfit: number;
  minScore: number;
  consecutiveLossLimit: number;
  strategies: string[];
}

export interface BotTrade {
  id: string;
  symbol: string;
  strategy: string;
  digit?: number;
  barrier?: number;
  stake: number;
  signalScore: number;
  timestamp: number;
  status: 'pending' | 'won' | 'lost';
  profit?: number;
  payout?: number;
}

export interface BotSession {
  runs: number;
  wins: number;
  losses: number;
  pnl: number;
  consecutiveLosses: number;
  winRate: number;
}

export interface BotStatus {
  running: boolean;
  config: BotConfig;
  session: BotSession;
}

export interface BotEvent {
  type: 'trade_placed' | 'trade_result' | 'stopped' | 'error' | 'status';
  trade?: BotTrade;
  session: BotSession;
  running?: boolean;
  reason?: string;
  error?: string;
}

export interface TradeRecord {
  id: string;
  symbol: string;
  strategy: string;
  digit?: number;
  barrier?: number;
  stake: number;
  won: boolean;
  profit: number;
  timestamp: number;
  source: 'bot' | 'manual';
}

export interface ManualTradeResult {
  tradeId: string;
  symbol: string;
  strategy: string;
  digit?: number;
  barrier?: number;
  stake: number;
  won: boolean;
  profit: number;
  timestamp: number;
}
