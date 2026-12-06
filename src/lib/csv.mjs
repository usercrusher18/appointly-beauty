/**
 * Serialize one CSV field and neutralize spreadsheet formula injection.
 * Values are always quoted so commas, quotes and newlines remain data.
 * @param {unknown} value
 * @returns {string}
 */
export function csvCell(value) {
  const raw = String(value ?? "");
  const safe = /^[\\u0000-\\u0020]*[=+@-]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}
