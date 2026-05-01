// Persisted record of which traders we're currently copying. Deriv tracks the
// authoritative copy state on its side, but storing it locally lets us
// re-display it in the UI immediately on reload, and re-issue copy_start on
// server restart in case Deriv's session was severed.
//
// File: server/data/copy-targets.json
// Shape: { targets: [{ traderToken, label, filters, startedAt }] }
//
// Hardening note: trader tokens here are READ-ONLY tokens shared by the trader
// — they don't grant trade permission. Still treated as sensitive (file 0600
// where supported, masked when surfaced to clients).

const fs = require('fs');
const path = require('path');

const STORE_FILE = path.join(__dirname, '..', 'data', 'copy-targets.json');

function load() {
  try {
    if (!fs.existsSync(STORE_FILE)) return { targets: [] };
    return JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
  } catch { return { targets: [] }; }
}

function save(store) {
  fs.mkdirSync(path.dirname(STORE_FILE), { recursive: true });
  fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2));
  try { fs.chmodSync(STORE_FILE, 0o600); } catch { /* Windows */ }
}

function addTarget(target) {
  const store = load();
  // Replace if same trader already exists (new filters)
  const next = store.targets.filter(t => t.traderToken !== target.traderToken);
  next.push({ ...target, startedAt: target.startedAt || new Date().toISOString() });
  save({ targets: next });
}

function removeTarget(traderToken) {
  const store = load();
  save({ targets: store.targets.filter(t => t.traderToken !== traderToken) });
}

function listTargets() {
  return load().targets;
}

function maskToken(t) {
  if (!t || t.length < 8) return '***';
  return `${t.slice(0, 4)}…${t.slice(-4)}`;
}

// Sanitize a target before sending to clients — never expose full tokens.
function publicTarget(t) {
  return {
    traderTokenMasked: maskToken(t.traderToken),
    label: t.label,
    filters: t.filters || {},
    startedAt: t.startedAt,
  };
}

module.exports = { load, save, addTarget, removeTarget, listTargets, publicTarget, maskToken };
