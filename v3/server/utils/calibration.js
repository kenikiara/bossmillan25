// Calibration map: raw confidence score → empirical win rate from backtests.
//
// Initially empty — the system operates in "uncalibrated" mode and uses raw
// confidence directly. Run the backtester after collecting ≥3 months of tick
// data, then populate the maps below from its JSON report.
//
// Map structure:
//   { [strategy]: { [symbol]: Array<{ rawLow, rawHigh, trueWinRate }> } }
//
// The backtester writes calibration output to server/data/calibration.json.
// Call loadFromFile() at server startup to hot-load it.

const fs = require('fs');
const path = require('path');

const CALIBRATION_FILE = path.join(__dirname, '..', 'data', 'calibration.json');

let calibrationMaps = {};

function loadFromFile() {
  try {
    if (!fs.existsSync(CALIBRATION_FILE)) return;
    calibrationMaps = JSON.parse(fs.readFileSync(CALIBRATION_FILE, 'utf8'));
    console.log('[Calibration] Loaded from', CALIBRATION_FILE);
  } catch (err) {
    console.error('[Calibration] Load error:', err.message);
  }
}

// Returns the calibrated win rate for a signal, or null if no calibration exists.
// When null, callers should use the raw confidence score as a fallback.
function calibrate(rawScore, strategy, symbol) {
  const strat = calibrationMaps[strategy];
  if (!strat) return null;
  const symMap = strat[symbol] || strat['*']; // '*' = any symbol fallback
  if (!symMap || !Array.isArray(symMap)) return null;

  for (const bucket of symMap) {
    if (rawScore >= bucket.rawLow && rawScore < bucket.rawHigh) {
      return bucket.trueWinRate;
    }
  }
  return null;
}

// Returns calibrated win rate or falls back to raw score when uncalibrated.
function calibrateOrRaw(rawScore, strategy, symbol) {
  return calibrate(rawScore, strategy, symbol) ?? rawScore;
}

// Returns true if calibration data exists for this strategy+symbol pair.
function isCalibrated(strategy, symbol) {
  const strat = calibrationMaps[strategy];
  if (!strat) return false;
  return !!(strat[symbol] || strat['*']);
}

// Persist an updated calibration map (called by backtester).
function saveToFile(maps) {
  fs.mkdirSync(path.dirname(CALIBRATION_FILE), { recursive: true });
  fs.writeFileSync(CALIBRATION_FILE, JSON.stringify(maps, null, 2));
  calibrationMaps = maps;
}

// Returns the full calibration map for inspection / charting.
function getMap() {
  return calibrationMaps;
}

module.exports = { loadFromFile, calibrate, calibrateOrRaw, isCalibrated, saveToFile, getMap };
