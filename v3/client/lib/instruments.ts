import type { Instrument } from './types';

export const INSTRUMENTS: Instrument[] = [
  // Volatility Standard
  { id: 'R_10', name: 'Volatility 10 Index', shortName: 'V10', group: 'Volatility' },
  { id: 'R_25', name: 'Volatility 25 Index', shortName: 'V25', group: 'Volatility' },
  { id: 'R_50', name: 'Volatility 50 Index', shortName: 'V50', group: 'Volatility' },
  { id: 'R_75', name: 'Volatility 75 Index', shortName: 'V75', group: 'Volatility' },
  { id: 'R_100', name: 'Volatility 100 Index', shortName: 'V100', group: 'Volatility' },
  // Volatility 1s
  { id: '1HZ10V', name: 'Volatility 10 (1s) Index', shortName: 'V10(1s)', group: 'Volatility 1s' },
  { id: '1HZ25V', name: 'Volatility 25 (1s) Index', shortName: 'V25(1s)', group: 'Volatility 1s' },
  { id: '1HZ50V', name: 'Volatility 50 (1s) Index', shortName: 'V50(1s)', group: 'Volatility 1s' },
  { id: '1HZ75V', name: 'Volatility 75 (1s) Index', shortName: 'V75(1s)', group: 'Volatility 1s' },
  { id: '1HZ100V', name: 'Volatility 100 (1s) Index', shortName: 'V100(1s)', group: 'Volatility 1s' },
  // Crash
  { id: 'CRASH300N', name: 'Crash 300 Index', shortName: 'C300', group: 'Crash' },
  { id: 'CRASH500', name: 'Crash 500 Index', shortName: 'C500', group: 'Crash' },
  { id: 'CRASH1000', name: 'Crash 1000 Index', shortName: 'C1000', group: 'Crash' },
  // Boom
  { id: 'BOOM300N', name: 'Boom 300 Index', shortName: 'B300', group: 'Boom' },
  { id: 'BOOM500', name: 'Boom 500 Index', shortName: 'B500', group: 'Boom' },
  { id: 'BOOM1000', name: 'Boom 1000 Index', shortName: 'B1000', group: 'Boom' },
  // Jump
  { id: 'JD10', name: 'Jump 10 Index', shortName: 'J10', group: 'Jump' },
  { id: 'JD25', name: 'Jump 25 Index', shortName: 'J25', group: 'Jump' },
  { id: 'JD50', name: 'Jump 50 Index', shortName: 'J50', group: 'Jump' },
  { id: 'JD75', name: 'Jump 75 Index', shortName: 'J75', group: 'Jump' },
  { id: 'JD100', name: 'Jump 100 Index', shortName: 'J100', group: 'Jump' },
  // Step
  { id: 'STPIDX10', name: 'Step Index', shortName: 'Step', group: 'Step' },
];

export const INSTRUMENT_MAP = new Map(INSTRUMENTS.map((i) => [i.id, i]));

export function getInstrument(id: string): Instrument | undefined {
  return INSTRUMENT_MAP.get(id);
}

export const INSTRUMENT_GROUPS = [...new Set(INSTRUMENTS.map((i) => i.group))];
