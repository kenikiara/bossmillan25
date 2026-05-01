#!/usr/bin/env node
// Standalone tick archiver. Connects to Deriv, subscribes to a set of symbols,
// and writes every tick to server/data/ticks/<symbol>/<YYYY-MM>.csv.
// Does NOT trade. Does NOT run analysis. Pure data collection.
//
// Usage:
//   node server/utils/archive.js                   (uses default symbol set)
//   node server/utils/archive.js R_10,R_25,R_75    (custom symbol list)
//
// Requires DERIV_API_TOKEN in server/.env (read-only token is fine — we do not place trades here).
// App ID falls back to DERIV_APP_ID env var, then 1089.

require('dotenv').config();
const DerivClient = require('./derivClient');
const { archiveTick } = require('./tickArchive');
const { extractLastDigit } = require('./analysisEngine');

const DEFAULT_SYMBOLS = [
  'R_10', 'R_25', 'R_50', 'R_75', 'R_100',
  '1HZ10V', '1HZ25V', '1HZ50V', '1HZ75V', '1HZ100V',
];

async function main() {
  const arg = process.argv[2];
  const symbols = arg ? arg.split(',').map(s => s.trim()).filter(Boolean) : DEFAULT_SYMBOLS;
  const appId = process.env.DERIV_APP_ID || '1089';
  const token = process.env.DERIV_API_TOKEN;

  if (!token) {
    console.error('[Archive] DERIV_API_TOKEN missing in server/.env');
    process.exit(1);
  }

  console.log(`[Archive] Starting tick archiver for ${symbols.length} symbols`);
  console.log(`[Archive] Symbols: ${symbols.join(', ')}`);

  const client = new DerivClient(appId);
  await client.connect();
  await client.authorize(token);
  console.log('[Archive] Authorized — beginning subscriptions');

  const counts = Object.fromEntries(symbols.map(s => [s, 0]));
  let total = 0;

  for (const symbol of symbols) {
    client.subscribe(symbol, ({ symbol: sym, quote, epoch }) => {
      try {
        const digit = extractLastDigit(quote, sym);
        archiveTick(sym, epoch, quote, digit);
        counts[sym]++;
        total++;
      } catch (err) {
        console.error(`[Archive] Tick error on ${sym}:`, err.message);
      }
    });
  }

  // Periodic status line
  setInterval(() => {
    const snapshot = symbols.map(s => `${s}=${counts[s]}`).join(' ');
    console.log(`[Archive] total=${total} | ${snapshot}`);
  }, 30_000);

  // Graceful shutdown
  const shutdown = () => {
    console.log('\n[Archive] Stopping. Final counts:');
    for (const s of symbols) console.log(`  ${s}: ${counts[s]} ticks`);
    client.disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  console.log('[Archive] Running. Press Ctrl+C to stop.');
}

main().catch(err => {
  console.error('[Archive] Fatal:', err);
  process.exit(1);
});
