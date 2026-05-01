// Signal validator — pluggable interface for an external signal review layer.
//
// Default behaviour: neutral pass-through (no adjustment, no rejection).
// This file exists so Plan B keeps a clean injection point for future validators
// (LLM analyst, secondary statistical model, external service, etc.) without
// re-wiring the autoTrader. To enable a validator later, set the env var
// SIGNAL_VALIDATOR=<name> and add the implementation below.
//
// Contract:
//   validateSignal({ symbol, recentDigits, signal, layer1, layer2 }) →
//     Promise<{ adjustment: -1 | 0 | 1, reason: string }>
//
// Adjustment semantics (used by Plan B sizing in positionSizing.planBStake):
//   -1 → reject / down-weight (0.7× sizing)
//    0 → neutral / proceed at base size
//    1 → confirm / up-weight (1.3× sizing)

async function validateSignal(/* args */) {
  return { adjustment: 0, reason: 'No external validator configured.' };
}

module.exports = { validateSignal };
