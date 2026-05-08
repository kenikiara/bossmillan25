export interface BreakdownItem {
  value: string | number;
  score: number;
  label: string;
}

export interface Signal {
  id: string;
  symbol: string;
  strategy: 'MATCHES' | 'DIFFERS' | 'OVER' | 'UNDER' | 'EVEN' | 'ODD';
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
  strategy: 'MATCHES' | 'DIFFERS' | 'OVER' | 'UNDER' | 'EVEN' | 'ODD';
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
  mode: 'manual' | 'planA' | 'planB';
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
  calibratedWinRate?: number | null;
  mode?: string;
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
  startingBankroll?: number;
  dailyLoss?: number;
  dailyPnl?: number;
  cooldownUntil?: number;
  activeTrades?: number;
}

export interface BotStatus {
  running: boolean;
  mode: 'manual' | 'planA' | 'planB';
  config: BotConfig;
  session: BotSession;
}

export interface BotEvent {
  type: 'trade_placed' | 'trade_result' | 'stopped' | 'error' | 'status';
  trade?: BotTrade;
  session: BotSession;
  mode?: 'manual' | 'planA' | 'planB';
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

export interface MultiplierSignal {
  id: string;
  product: 'MULTIPLIER';
  strategy: 'MULTUP' | 'MULTDOWN';
  contractType: 'MULTUP' | 'MULTDOWN';
  symbol: string;
  confidence: number;
  score: number;
  suggestedMultiplier: number;
  entryPrice: number;
  stopLossPrice: number;
  takeProfitPrice: number;
  stopLossDelta: number;
  takeProfitDelta: number;
  atr: number;
  expectedPayout: number;
  timestamp: number;
  calibratedWinRate?: number;
  breakdown: Record<string, BreakdownItem>;
}

export interface MultiplierContractUpdate {
  contractId: string | number;
  currentSpot?: number;
  bidPrice?: number;
  profit?: number;
  isSold?: boolean | number;
}

export interface AccumulatorSignal {
  id: string;
  product: 'ACCUMULATOR';
  strategy: 'ACCU';
  contractType: 'ACCU';
  symbol: string;
  confidence: number;
  score: number;
  suggestedGrowthRate: number;     // e.g. 0.01, 0.02 ... 0.05
  takeProfitFraction: number;       // target profit as fraction of stake
  ticksToTarget: number;            // ticks to compound to TP at this growth rate
  entryPrice: number;
  atr: number;
  atrRatio: number;
  expectedPayout: number;           // = takeProfitFraction
  timestamp: number;
  calibratedWinRate?: number;
  breakdown: Record<string, BreakdownItem>;
}

export interface AccumulatorContractUpdate {
  contractId: string | number;
  currentSpot?: number;
  highBarrier?: number;
  lowBarrier?: number;
  tickCount?: number;
  profit?: number;
  isSold?: boolean | number;
}

export interface EvenOddStat {
  symbol: string;
  evenPct: number;
  oddPct: number;
  dominating: 'EVEN' | 'ODD' | null;
  strength: number;
  trending: boolean;
  trendDelta: number;
  baseline: number;
  consecutiveOpposite: number;
  ready: boolean;
  lastDigit: number;
  sampleSize: number;
  tickCount: number;
}

export interface EOBotSession {
  trades: number;
  wins: number;
  losses: number;
  pnl: number;
  consecutiveLosses: number;
}

export interface EOBotEvent {
  type: 'started' | 'stopped' | 'trade_placed' | 'trade_result';
  running: boolean;
  session: EOBotSession;
  reason?: string;
  trade?: {
    id: string;
    symbol: string;
    strategy: 'EVEN' | 'ODD';
    stake: number;
    timestamp: number;
    status: 'pending' | 'won' | 'lost' | 'inconclusive';
    profit: number | null;
  };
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
