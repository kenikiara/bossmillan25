const fs = require('fs');
const path = require('path');

const ARCHIVE_DIR = path.join(__dirname, '..', 'data', 'ticks');
const writers = new Map(); // key `${symbol}_${YYYY-MM}` -> WriteStream

function getStream(symbol) {
  const month = new Date().toISOString().slice(0, 7); // "2026-04"
  const key = `${symbol}_${month}`;
  if (writers.has(key)) return writers.get(key);

  const dir = path.join(ARCHIVE_DIR, symbol);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${month}.csv`);
  const needsHeader = !fs.existsSync(file);
  const stream = fs.createWriteStream(file, { flags: 'a' });
  if (needsHeader) stream.write('epoch,quote,digit\n');
  writers.set(key, stream);
  return stream;
}

function archiveTick(symbol, epoch, quote, digit) {
  try {
    getStream(symbol).write(`${epoch},${quote},${digit}\n`);
  } catch (err) {
    console.error('[TickArchive] Write error:', err.message);
  }
}

// Load ticks for a symbol between two months (inclusive), e.g. '2025-08' to '2026-03'.
// Returns array of { epoch, quote, digit }.
function loadTicks(symbol, fromMonth, toMonth) {
  const ticks = [];
  const dir = path.join(ARCHIVE_DIR, symbol);
  if (!fs.existsSync(dir)) return ticks;

  const months = _monthRange(fromMonth, toMonth);
  for (const month of months) {
    const file = path.join(dir, `${month}.csv`);
    if (!fs.existsSync(file)) continue;
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    for (let i = 1; i < lines.length; i++) { // skip header
      const parts = lines[i].split(',');
      if (parts.length < 3) continue;
      ticks.push({
        epoch: Number(parts[0]),
        quote: Number(parts[1]),
        digit: Number(parts[2]),
      });
    }
  }
  return ticks;
}

function _monthRange(from, to) {
  const months = [];
  let [y, m] = from.split('-').map(Number);
  const [ey, em] = to.split('-').map(Number);
  while (y < ey || (y === ey && m <= em)) {
    months.push(`${y}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) { m = 1; y++; }
  }
  return months;
}

// List available symbol directories in the archive.
function listSymbols() {
  if (!fs.existsSync(ARCHIVE_DIR)) return [];
  return fs.readdirSync(ARCHIVE_DIR).filter(f =>
    fs.statSync(path.join(ARCHIVE_DIR, f)).isDirectory()
  );
}

module.exports = { archiveTick, loadTicks, listSymbols };
