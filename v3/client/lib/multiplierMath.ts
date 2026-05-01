// Client mirror of server/utils/multiplierMath.js. Same formulas — used by the
// Manage panel to show price-level + USD-amount side by side and convert
// between the two as the user drags / types.
//
// Per Deriv: limit_order.stop_loss / take_profit are absolute USD amounts
// (account currency), not price levels.
//   P&L = stake × multiplier × (price_change / entry_price)

export function priceToLossAmount(
  entryPrice: number, slPrice: number, stake: number, multiplier: number, direction: 'UP' | 'DOWN',
): number | null {
  if (!Number.isFinite(entryPrice) || !Number.isFinite(slPrice)) return null;
  if (entryPrice <= 0 || stake <= 0 || multiplier <= 0) return null;
  const isLossSide = direction === 'UP' ? (slPrice < entryPrice) : (slPrice > entryPrice);
  if (!isLossSide) return null;
  const adverseMove = Math.abs(entryPrice - slPrice) / entryPrice;
  return Math.round(stake * multiplier * adverseMove * 100) / 100;
}

export function priceToProfitAmount(
  entryPrice: number, tpPrice: number, stake: number, multiplier: number, direction: 'UP' | 'DOWN',
): number | null {
  if (!Number.isFinite(entryPrice) || !Number.isFinite(tpPrice)) return null;
  if (entryPrice <= 0 || stake <= 0 || multiplier <= 0) return null;
  const isProfitSide = direction === 'UP' ? (tpPrice > entryPrice) : (tpPrice < entryPrice);
  if (!isProfitSide) return null;
  const favorableMove = Math.abs(tpPrice - entryPrice) / entryPrice;
  return Math.round(stake * multiplier * favorableMove * 100) / 100;
}

export function lossAmountToPrice(
  entryPrice: number, lossUsd: number, stake: number, multiplier: number, direction: 'UP' | 'DOWN',
): number | null {
  if (!Number.isFinite(entryPrice) || !Number.isFinite(lossUsd)) return null;
  const adverseMove = lossUsd / (stake * multiplier);
  return direction === 'UP'
    ? entryPrice * (1 - adverseMove)
    : entryPrice * (1 + adverseMove);
}

export function profitAmountToPrice(
  entryPrice: number, profitUsd: number, stake: number, multiplier: number, direction: 'UP' | 'DOWN',
): number | null {
  if (!Number.isFinite(entryPrice) || !Number.isFinite(profitUsd)) return null;
  const favorableMove = profitUsd / (stake * multiplier);
  return direction === 'UP'
    ? entryPrice * (1 + favorableMove)
    : entryPrice * (1 - favorableMove);
}
