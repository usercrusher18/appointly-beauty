import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_LANGUAGE, dictionaries, resolveLanguage } from "../src/lib/i18n/index.mjs";
import { formatMinorCurrency, parseToMinorCurrency } from "../src/lib/currency.mjs";

function collectKeys(obj, prefix = "") {
  return Object.entries(obj).flatMap(([k, v]) => {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      return collectKeys(v, path);
    }
    return [path];
  });
}

test("default language is Azerbaijani and fallback resolves safely", () => {
  assert.equal(DEFAULT_LANGUAGE, "az");
  assert.equal(resolveLanguage(undefined), "az");
  assert.equal(resolveLanguage("fr"), "az");
  assert.equal(resolveLanguage("en"), "en");
});

test("az and en dictionaries have identical translation keys", () => {
  const azKeys = collectKeys(dictionaries.az).sort();
  const enKeys = collectKeys(dictionaries.en).sort();
  assert.deepEqual(azKeys, enKeys);
});

test("AZN minor currency units format and parse accurately", () => {
  assert.equal(formatMinorCurrency(2500, "AZN"), "25 ₼");
  assert.equal(formatMinorCurrency(2550, "AZN"), "25.50 ₼");
  assert.equal(parseToMinorCurrency("25.50"), 2550);
  assert.equal(parseToMinorCurrency("19,00"), 1900);
  assert.equal(parseToMinorCurrency("-5"), 0);
});
