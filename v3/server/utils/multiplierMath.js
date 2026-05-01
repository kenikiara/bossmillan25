// Math utilities for multiplier contracts.
//
// Deriv's MULTUP/MULTDOWN P&L formula on synthetic indices:
//   P&L = stake × multiplier × (price_change / entry_price)
//
//   where price_change is positive in the direction of the trade (UP: spot − entry,
//   DOWN: entry − spot). Loss is bounded by stake (auto-stop-out).
//
// `limit_order.stop_loss` / `limit_order.take_profit` are absolute USD amounts
// (account currency), NOT price levels:
//   stop_loss:   the maximum loss (a positive number) — close when P&L ≤ −stop_loss
//   take_profit: the target profit                    — close when P&L ≥ +take_profit

// Convert a desired price-level SL into the USD loss-amount Deriv expects.
// Returns null if the SL price is not "loss-side" of entry for this direction.
function priceToLossAmount({ entryPrice, slPrice, stake, multiplier, direction }) {
  if (!Number.isFinite(entryPrice) || !Number.isFinite(slPrice)) return null;
  if (entryPrice <= 0 || stake <= 0 || multiplier <= 0) return null;

  // For UP, SL must be below entry. For DOWN, above. Otherwise it's actually a TP.
  const isLossSide = direction === 'UP' ? (slPrice < entryPrice) : (slPrice > entryPrice);
  if (!isLossSide) return null;

  const adverseMove = Math.abs(entryPrice - slPrice) / entryPrice;
  const loss = stake * multiplier * adverseMove;
  // Round to 2dp; Deriv typically rejects more precision
  return Math.round(loss * 100) / 100;
}

// Convert a desired price-level TP into the USD profit-amount.
function priceToProfitAmount({ entryPrice, tpPrice, stake, multiplier, direction }) {
  if (!Number.isFinite(entryPrice) || !Number.isFinite(tpPrice)) return null;
  if (entryPrice <= 0 || stake <= 0 || multiplier <= 0) return null;

  const isProfitSide = direction === 'UP' ? (tpPrice > entryPrice) : (tpPrice < entryPrice);
  if (!isProfitSide) return null;

  const favorableMove = Math.abs(tpPrice - entryPrice) / entryPrice;
  const profit = stake * multiplier * favorableMove;
  return Math.round(profit * 100) / 100;
}

// Inverse: given a USD loss amount, what price level does it imply?
function lossAmountToPrice({ entryPrice, lossUsd, stake, multiplier, direction }) {
  if (!Number.isFinite(entryPrice) || !Number.isFinite(lossUsd)) return null;
  const adverseMove = lossUsd / (stake * multiplier); // fraction
  return direction === 'UP'
    ? entryPrice * (1 - adverseMove)
    : entryPrice * (1 + adverseMove);
}

// Inverse: given a USD profit amount, what price level does it imply?
function profitAmountToPrice({ entryPrice, profitUsd, stake, multiplier, direction }) {
  if (!Number.isFinite(entryPrice) || !Number.isFinite(profitUsd)) return null;
  const favorableMove = profitUsd / (stake * multiplier);
  return direction === 'UP'
    ? entryPrice * (1 + favorableMove)
    : entryPrice * (1 - favorableMove);
}

module.exports = {
  priceToLossAmount,
  priceToProfitAmount,
  lossAmountToPrice,
  profitAmountToPrice,
};
