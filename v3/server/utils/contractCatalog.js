// Contract Catalog — single source of truth for symbol metadata.
//
// Replaces the hardcoded PIP_SIZE table in analysisEngine.js. Loads dynamically
// from Deriv's `active_symbols` and `contracts_for` calls when the server has
// an authorized connection. Falls back to a static table for offline use
// (backtester, tests, cold start).
//
// All lookups are SYNCHRONOUS — the cache is populated up front by loadCatalog()
// and read by hot-path code (extractLastDigit on every tick).
//
// Usage:
//   const catalog = require('./contractCatalog');
//   await catalog.loadActiveSymbols(deriv);     // once per connection
//   await catalog.loadContractsFor(deriv, 'R_10');
//   catalog.getPipSize('R_10');                  // sync
//   catalog.getContractTypes('R_10');            // sync
//   catalog.getMultipliers('R_100');             // sync, for MULTUP/DOWN
//   catalog.getGrowthRates('R_100');             // sync, for ACCU

// Static fallback so the system works offline (backtester, tests, cold start).
// These match the values originally hardcoded in analysisEngine.js so already-
// archived ticks read back consistently. The dynamic loader overrides these
// with live values from Deriv whenever a connection is authorized.
const FALLBACK_PIPS = {
  // Standard volatility indices — pip 0.001 → 3 decimal places
  R_10: 3, R_25: 3, R_50: 3, R_75: 3,
  // R_100 uses pip 0.01 → 2 decimal places (prices ~500-600 range)
  R_100: 2,
  // 1s volatility indices use pip 0.01 → 2 decimal places
  '1HZ10V': 2, '1HZ25V': 2, '1HZ50V': 2, '1HZ75V': 2, '1HZ100V': 2,
  // Crash/Boom/Jump/Step — pip 0.01 → 2 decimal places
  CRASH300N: 2, CRASH500: 2, CRASH1000: 2,
  BOOM300N: 2,  BOOM500: 2,  BOOM1000: 2,
  JD10: 2, JD25: 2, JD50: 2, JD75: 2, JD100: 2,
  STPIDX10: 4,
};
const DEFAULT_PIP = 2;

const pipsCache = {};            // symbol -> number
const symbolMeta = {};           // symbol -> { displayName, market, submarket, exchangeIsOpen }
const contractsCache = {};       // symbol -> { contractTypes: Set, byType: Map }
let lastLoaded = { activeSymbols: 0, contractsFor: {} };

// ── Loaders ───────────────────────────────────────────────────────────────────

async function loadActiveSymbols(derivClient) {
  if (!derivClient || !derivClient.connected) return;
  try {
    const resp = await derivClient.activeSymbols('basic');
    const list = resp.active_symbols || [];
    for (const sym of list) {
      const code = sym.symbol;
      // Deriv's `pip` field is the smallest price increment (e.g. 0.01).
      // Convert to decimal-place count: pip 0.01 → 2, pip 0.001 → 3.
      const decimals = pipDecimals(sym.pip);
      if (Number.isInteger(decimals)) pipsCache[code] = decimals;

      symbolMeta[code] = {
        displayName: sym.display_name,
        market: sym.market,
        submarket: sym.submarket,
        exchangeIsOpen: sym.exchange_is_open === 1,
        minStake: sym.min_contract_duration,
      };
    }
    lastLoaded.activeSymbols = Date.now();
    console.log(`[Catalog] Loaded ${list.length} active symbols, ${Object.keys(pipsCache).length} pip sizes cached`);
  } catch (err) {
    console.error('[Catalog] active_symbols error:', err.message);
  }
}

async function loadContractsFor(derivClient, symbol, currency = 'USD') {
  if (!derivClient || !derivClient.connected) return;
  // Refresh at most every 30 minutes per symbol
  const last = lastLoaded.contractsFor[symbol] || 0;
  if (Date.now() - last < 30 * 60 * 1000 && contractsCache[symbol]) return;

  try {
    const resp = await derivClient.contractsFor(symbol, currency);
    const available = resp.contracts_for?.available || [];

    const contractTypes = new Set();
    const byType = new Map();
    const multipliers = new Set();
    const growthRates = new Set();

    for (const item of available) {
      contractTypes.add(item.contract_type);
      const list = byType.get(item.contract_type) || [];
      list.push({
        market: item.market,
        minDuration: item.min_contract_duration,
        maxDuration: item.max_contract_duration,
        barriers: item.barriers,
        barrier: item.barrier,
        tradingPeriodEnd: item.trading_period_end,
      });
      byType.set(item.contract_type, list);

      // Pull multipliers (MULTUP/MULTDOWN) and growth_rates (ACCU)
      if (Array.isArray(item.multiplier_range)) {
        item.multiplier_range.forEach(m => multipliers.add(Number(m)));
      }
      if (Array.isArray(item.growth_rate_range)) {
        item.growth_rate_range.forEach(g => growthRates.add(Number(g)));
      }
    }

    contractsCache[symbol] = {
      contractTypes,
      byType,
      multipliers: [...multipliers].sort((a, b) => a - b),
      growthRates: [...growthRates].sort((a, b) => a - b),
    };
    lastLoaded.contractsFor[symbol] = Date.now();
    console.log(`[Catalog] ${symbol}: ${contractTypes.size} contract types, ${multipliers.size} multipliers, ${growthRates.size} growth rates`);
  } catch (err) {
    console.error(`[Catalog] contracts_for(${symbol}) error:`, err.message);
  }
}

// ── Sync lookups (hot path) ──────────────────────────────────────────────────

function getPipSize(symbol) {
  return pipsCache[symbol] ?? FALLBACK_PIPS[symbol] ?? DEFAULT_PIP;
}

function getSymbolMeta(symbol) {
  return symbolMeta[symbol] || null;
}

function getContractTypes(symbol) {
  return contractsCache[symbol]?.contractTypes ?? new Set();
}

function hasContractType(symbol, contractType) {
  const set = contractsCache[symbol]?.contractTypes;
  return set ? set.has(contractType) : false;
}

function getMultipliers(symbol) {
  return contractsCache[symbol]?.multipliers ?? [];
}

function getGrowthRates(symbol) {
  return contractsCache[symbol]?.growthRates ?? [];
}

function getDurationRange(symbol, contractType) {
  const list = contractsCache[symbol]?.byType.get(contractType);
  if (!list || list.length === 0) return null;
  // Take the broadest range across variants
  const min = list.map(x => x.minDuration).filter(Boolean).sort()[0];
  const max = list.map(x => x.maxDuration).filter(Boolean).sort().pop();
  return { min, max };
}

function isLoaded() {
  return Object.keys(pipsCache).length > 0;
}

function listLoadedSymbols() {
  return Object.keys(pipsCache);
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function pipDecimals(pipValue) {
  if (pipValue == null) return null;
  const n = Number(pipValue);
  if (!Number.isFinite(n) || n <= 0) return null;
  // Count decimals: 0.001 → 3, 0.01 → 2, 1 → 0, 100 → 0
  const s = n.toString();
  if (s.includes('.')) return s.split('.')[1].length;
  // Scientific notation case (e.g. 1e-5)
  if (s.includes('e-')) return parseInt(s.split('e-')[1], 10);
  return 0;
}

module.exports = {
  loadActiveSymbols,
  loadContractsFor,
  getPipSize,
  getSymbolMeta,
  getContractTypes,
  hasContractType,
  getMultipliers,
  getGrowthRates,
  getDurationRange,
  isLoaded,
  listLoadedSymbols,
  // Exposed for tests / introspection
  _internal: { pipsCache, symbolMeta, contractsCache, FALLBACK_PIPS },
};
