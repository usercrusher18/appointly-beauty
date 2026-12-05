/**
 * Format integer minor currency units (e.g. qəpik) into display string.
 * @param {number} amountMinor
 * @param {string} [currency='AZN']
 * @returns {string}
 */
export function formatMinorCurrency(amountMinor, currency = "AZN") {
  const safeMinor = Number.isFinite(amountMinor) ? Math.round(amountMinor) : 0;
  const major = safeMinor / 100;
  const formatted = Number.isInteger(major) ? String(major) : major.toFixed(2);
  if (currency === "AZN") {
    return `${formatted} ₼`;
  }
  if (currency === "USD") {
    return `$${formatted}`;
  }
  return `${formatted} ${currency}`;
}

/**
 * Parse a major currency string/number (e.g. "25.50") into integer minor units (2550).
 * @param {string | number} value
 * @returns {number}
 */
export function parseToMinorCurrency(value) {
  const numeric = typeof value === "number" ? value : Number(String(value).replace(",", ".").trim());
  if (!Number.isFinite(numeric) || numeric < 0) {
    return 0;
  }
  return Math.round(numeric * 100);
}
