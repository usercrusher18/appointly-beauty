import type { az } from "./az.mjs";

export type LanguageCode = "az" | "en";
export type Dictionary = typeof az;

export const DEFAULT_LANGUAGE: LanguageCode;
export const SUPPORTED_LANGUAGES: readonly LanguageCode[];
export const LANGUAGE_COOKIE_NAME: string;

export const dictionaries: Record<LanguageCode, Dictionary>;
export function resolveLanguage(lang: string | null | undefined): LanguageCode;
export function getDictionary(lang?: LanguageCode): Dictionary;
