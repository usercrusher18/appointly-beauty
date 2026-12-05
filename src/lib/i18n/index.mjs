import { az } from "./az.mjs";
import { en } from "./en.mjs";

export const DEFAULT_LANGUAGE = "az";
export const SUPPORTED_LANGUAGES = ["az", "en"];
export const LANGUAGE_COOKIE_NAME = "appointly_lang";

export const dictionaries = { az, en };

/**
 * Resolve a safe language code, defaulting to 'az'.
 * @param {string | null | undefined} lang
 * @returns {'az' | 'en'}
 */
export function resolveLanguage(lang) {
  if (lang === "en") return "en";
  return "az";
}

/**
 * Get the full dictionary for a language.
 * @param {'az' | 'en'} [lang='az']
 */
export function getDictionary(lang = DEFAULT_LANGUAGE) {
  return dictionaries[resolveLanguage(lang)];
}
