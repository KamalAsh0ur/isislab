export type Locale ='ar'|'en';
export type Direction ='rtl'|'ltr';

export interface LocaleConfig {
 locale: Locale;
 direction: Direction;
 fontFamily: string;
}

export const LOCALE_CONFIGS: Record<Locale, LocaleConfig> = {
 ar: {
 locale:'ar',
 direction:'rtl',
 fontFamily:'"Noto Sans Arabic","Tajawal","Inter", system-ui, sans-serif',
 },
 en: {
 locale:'en',
 direction:'ltr',
 fontFamily:'"Inter", system-ui, -apple-system, sans-serif',
 },
};

const STORAGE_KEY = 'isislab_locale';
const LEGACY_STORAGE_KEY = 'opensylab_locale';

/** Detect the initial locale from storage → browser → fallback */
export function detectLocale(): Locale {
 // 1. Saved preference (ISIS Lab first, legacy fallback for migration safety)
 const stored = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
 if (stored === 'ar' || stored === 'en') return stored;

 // 2. Browser language
 const browserLang = navigator.language?.toLowerCase() ?? '';
 if (browserLang.startsWith('ar')) return 'ar';

 // 3. Default: Arabic (SRS §5 — Arabic is the default language)
 return 'ar';
}

/** Persist the locale choice */
export function saveLocale(locale: Locale): void {
 localStorage.setItem(STORAGE_KEY, locale);
 localStorage.setItem(LEGACY_STORAGE_KEY, locale);
}

/** Apply locale-driven attributes to the <html> element */
export function applyLocaleToDocument(config: LocaleConfig): void {
 const html = document.documentElement;
 html.setAttribute('lang', config.locale);
 html.setAttribute('dir', config.direction);
 document.body.style.fontFamily = config.fontFamily;
}

// Translation system -------------------------------------------------------

import arTranslations from './ar.json';
import enTranslations from './en.json';

type TranslationDict = Record<string, string | Record<string, string>>;

const translationsMap: Record<Locale, TranslationDict> = {
 ar: arTranslations as unknown as TranslationDict,
 en: enTranslations as unknown as TranslationDict,
};

let currentLocale: Locale = detectLocale();
let currentTranslations: TranslationDict = translationsMap[currentLocale] || translationsMap.ar;

/**
 * Load translations for a locale.
 * Uses dynamic import so only the active language bundle is loaded.
 */
export async function loadTranslations(locale: Locale): Promise<void> {
 currentTranslations = translationsMap[locale] || translationsMap.ar;
 currentLocale = locale;
}

/**
 * Synchronous translation lookup.
 * Supports dot-notation keys: t('nav.dashboard') → translations.nav.dashboard
 * Falls back to the key itself if not found.
 */
export function t(key: string): string {
 const parts = key.split('.');
 // eslint-disable-next-line @typescript-eslint/no-explicit-any
 let value: any = currentTranslations;

 for (const part of parts) {
 if (value == null || typeof value !=='object') return key;
 value = value[part];
 }

 return typeof value ==='string'? value : key;
}

export function getCurrentLocale(): Locale {
 return currentLocale;
}
