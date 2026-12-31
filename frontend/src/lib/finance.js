/** Monthly repayment per ringgit borrowed. */
export function annuity(annualRatePct, years) {
  const r = annualRatePct / 1200, n = years * 12;
  return r === 0 ? 1 / n : r / (1 - Math.pow(1 + r, -n));
}

/** Highest price a household can carry under the loan assumptions. */
export function budgetFor(income, a) {
  const payment = income * (a.share / 100);
  return payment / annuity(a.rate, a.years) / (1 - a.deposit / 100);
}

export const instalment = (price, a) => price * (1 - a.deposit / 100) * annuity(a.rate, a.years);

/** Number of items <= x in an ascending array. */
export function countAtMost(sorted, x) {
  let lo = 0, hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] <= x) lo = mid + 1; else hi = mid;
  }
  return lo;
}

export const quantile = (sorted, q) =>
  sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : null;
