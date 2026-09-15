export type Locale = 'ar' | 'en';
export type Direction = 'rtl' | 'ltr';

export interface LocaleConfig {
  locale: Locale;
  direction: Direction;
  fontFamily: string;
}

export const LOCALE_CONFIGS: Record<Locale, LocaleConfig> = {
  ar: {
    locale: 'ar',
    direction: 'rtl',
    fontFamily: '"Noto Sans Arabic", "Tajawal", "Inter", system-ui, sans-serif',
  },
  en: {
    locale: 'en',
    direction: 'ltr',
    fontFamily: '"Inter", system-ui, -apple-system, sans-serif',
  },
};

const STORAGE_KEY = 'opensylab_locale';

/** Detect the initial locale from storage → browser → fallback */
export function detectLocale(): Locale {
  // 1. Saved preference
  const stored = localStorage.getItem(STORAGE_KEY);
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
}

/** Apply locale-driven attributes to the <html> element */
export function applyLocaleToDocument(config: LocaleConfig): void {
  const html = document.documentElement;
  html.setAttribute('lang', config.locale);
  html.setAttribute('dir', config.direction);
  document.body.style.fontFamily = config.fontFamily;
}

// Translation system -------------------------------------------------------

type TranslationDict = Record<string, string | Record<string, string>>;

let currentTranslations: TranslationDict = {};
let currentLocale: Locale = 'ar';

/**
 * Load translations for a locale.
 * Uses dynamic import so only the active language bundle is loaded.
 */
export async function loadTranslations(locale: Locale): Promise<void> {
  if (locale === 'ar') {
    const mod = await import('./ar.json');
    currentTranslations = mod.default;
  } else {
    const mod = await import('./en.json');
    currentTranslations = mod.default;
  }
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
    if (value == null || typeof value !== 'object') return key;
    value = value[part];
  }

  return typeof value === 'string' ? value : key;
}

export function getCurrentLocale(): Locale {
  return currentLocale;
}
