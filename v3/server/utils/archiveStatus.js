#!/usr/bin/env node
// Reports what's in the tick archive: per symbol, per month, count + date range.
// Use this to decide when there's enough data to run a backtest.
//
// Usage: node server/utils/archiveStatus.js

const fs = require('fs');
const path = require('path');
const { listSymbols } = require('./tickArchive');

const ARCHIVE_DIR = path.join(__dirname, '..', 'data', 'ticks');

function countLines(file) {
  // Subtract 1 for the CSV header. Cheap line counter for large files.
  const data = fs.readFileSync(file, 'utf8');
  const lines = data.split('\n').filter(Boolean);
  return Math.max(0, lines.length - 1);
}

function firstAndLastEpoch(file) {
  const data = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
  if (data.length < 2) return { first: null, last: null };
  const first = Number(data[1].split(',')[0]);
  const last = Number(data[data.length - 1].split(',')[0]);
  return { first, last };
}

function main() {
  if (!fs.existsSync(ARCHIVE_DIR)) {
    console.log('[ArchiveStatus] No archive directory yet (server/data/ticks does not exist).');
    console.log('Run `npm run archive` to start collecting.');
    return;
  }

  const symbols = listSymbols();
  if (symbols.length === 0) {
    console.log('[ArchiveStatus] Archive directory exists but is empty.');
    return;
  }

  console.log('Symbol      Month    Ticks     First                 Last');
  console.log('-'.repeat(78));

  let grandTotal = 0;
  for (const symbol of symbols.sort()) {
    const dir = path.join(ARCHIVE_DIR, symbol);
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.csv')).sort();
    let symTotal = 0;

    for (const file of files) {
      const month = file.replace('.csv', '');
      const full = path.join(dir, file);
      const count = countLines(full);
      const { first, last } = firstAndLastEpoch(full);
      const fStr = first ? new Date(first * 1000).toISOString().slice(0, 19) : '—';
      const lStr = last  ? new Date(last  * 1000).toISOString().slice(0, 19) : '—';

      console.log(
        symbol.padEnd(11) + ' ' +
        month.padEnd(8) + ' ' +
        String(count).padStart(8) + '  ' +
        fStr + '  ' + lStr
      );
      symTotal += count;
    }

    if (files.length > 1) {
      console.log(' '.repeat(20) + 'subtotal: ' + String(symTotal).padStart(8));
    }
    grandTotal += symTotal;
  }

  console.log('-'.repeat(78));
  console.log(`Total ticks across all symbols: ${grandTotal.toLocaleString()}`);

  // Backtest-readiness hint
  const minForBacktest = 50_000; // ~14 hours of standard volatility ticks (~1 tick/sec)
  console.log('');
  if (grandTotal < minForBacktest) {
    console.log(`Need ≥${minForBacktest.toLocaleString()} ticks per symbol before a meaningful backtest.`);
    console.log('Continue archiving — check back tomorrow.');
  } else {
    console.log('Sufficient data for a first-pass backtest. Run:');
    console.log('  npm run backtest -- <symbol> <fromMonth> <toMonth>');
  }
}

main();
