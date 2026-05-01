// Deriv App registration + OAuth token persistence.
//
// Two responsibilities:
//
// 1) Wrappers around app_register / app_list / app_update / app_delete so the
//    `npm run register-app` CLI can provision the app once and `app_markup_percentage`
//    can be configured cleanly.
//
// 2) Local token store. After OAuth redirect, the user lands back on the app
//    with one or more (token, loginid, currency) triples. We persist them to
//    server/data/tokens.json so the server can re-authorize on restart without
//    a fresh browser round-trip.
//
// Hardening note: this is a SINGLE-USER-PER-SERVER store. For a multi-tenant
// hosted deployment, replace tokens.json with an encrypted DB keyed by user
// session id. Tokens are written 0600 where the OS allows but are otherwise
// plaintext on disk — production would use envelope encryption with a KMS.

const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const TOKENS_FILE = path.join(__dirname, '..', 'data', 'tokens.json');
const APP_FILE    = path.join(__dirname, '..', 'data', 'app.json');

const DERIV_WS_URL = 'wss://ws.derivws.com/websockets/v3';

// ── App registration ────────────────────────────────────────────────────────

// One-shot WebSocket request without subscribing to anything. Used by the
// register-app CLI; the running server uses the long-lived DerivClient instead.
function _oneShot(payload, appIdForUrl = '1089') {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${DERIV_WS_URL}?app_id=${appIdForUrl}`, {
      headers: { Origin: 'https://app.deriv.com' },
    });
    const timer = setTimeout(() => {
      try { ws.terminate(); } catch {}
      reject(new Error('Deriv request timed out after 30s'));
    }, 30_000);
    ws.once('open', () => ws.send(JSON.stringify(payload)));
    ws.once('error', err => { clearTimeout(timer); reject(err); });
    ws.once('message', data => {
      clearTimeout(timer);
      try {
        const msg = JSON.parse(data);
        ws.close();
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg);
      } catch (err) { reject(err); }
    });
  });
}

async function registerApp({ token, name, redirectUri, scopes = ['read', 'trade'], markupPct = 0, verifyEmail }) {
  // Requires an admin-scoped API token from app.deriv.com → API Token.
  if (!token) throw new Error('Admin API token required');
  return _oneShot({
    authorize: token,
  }).then(() => _oneShot({
    app_register: 1,
    name,
    scopes,
    redirect_uri: redirectUri,
    verification_uri: verifyEmail || undefined,
    app_markup_percentage: markupPct,
  }));
}

async function listApps(token) {
  if (!token) throw new Error('Admin API token required');
  await _oneShot({ authorize: token });
  return _oneShot({ app_list: 1 });
}

async function updateApp({ token, appId, redirectUri, scopes, markupPct }) {
  if (!token) throw new Error('Admin API token required');
  await _oneShot({ authorize: token });
  return _oneShot({
    app_update: appId,
    redirect_uri: redirectUri,
    scopes,
    app_markup_percentage: markupPct,
  });
}

async function deleteApp({ token, appId }) {
  if (!token) throw new Error('Admin API token required');
  await _oneShot({ authorize: token });
  return _oneShot({ app_delete: appId });
}

// ── App config persistence ──────────────────────────────────────────────────

function saveAppConfig(cfg) {
  fs.mkdirSync(path.dirname(APP_FILE), { recursive: true });
  fs.writeFileSync(APP_FILE, JSON.stringify(cfg, null, 2));
}

function loadAppConfig() {
  try {
    if (!fs.existsSync(APP_FILE)) return null;
    return JSON.parse(fs.readFileSync(APP_FILE, 'utf8'));
  } catch { return null; }
}

// ── Token store ─────────────────────────────────────────────────────────────

// Persisted shape:
// { accounts: [{ token, loginid, currency }, ...], activeLoginid: 'CR12345' }

function saveTokens(store) {
  fs.mkdirSync(path.dirname(TOKENS_FILE), { recursive: true });
  fs.writeFileSync(TOKENS_FILE, JSON.stringify(store, null, 2));
  try {
    // Best-effort: tighten file permissions where the OS supports it
    fs.chmodSync(TOKENS_FILE, 0o600);
  } catch { /* Windows ignores chmod */ }
}

function loadTokens() {
  try {
    if (!fs.existsSync(TOKENS_FILE)) return { accounts: [], activeLoginid: null };
    return JSON.parse(fs.readFileSync(TOKENS_FILE, 'utf8'));
  } catch { return { accounts: [], activeLoginid: null }; }
}

function clearTokens() {
  try { fs.unlinkSync(TOKENS_FILE); } catch { /* file might not exist */ }
}

// Mask all but the last 4 chars of a token for safe logging / display
function maskToken(t) {
  if (!t || t.length < 8) return '***';
  return `${t.slice(0, 4)}…${t.slice(-4)}`;
}

// Strip tokens from an accounts list before returning to clients
function publicAccounts(accounts) {
  return (accounts || []).map(a => ({
    loginid: a.loginid,
    currency: a.currency,
    tokenMasked: maskToken(a.token),
  }));
}

module.exports = {
  registerApp,
  listApps,
  updateApp,
  deleteApp,
  saveAppConfig,
  loadAppConfig,
  saveTokens,
  loadTokens,
  clearTokens,
  maskToken,
  publicAccounts,
};
