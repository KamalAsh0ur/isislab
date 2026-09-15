import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { ReactNode } from 'react';
import type { Locale, Direction } from '../i18n/i18n';
import {
  detectLocale,
  saveLocale,
  loadTranslations,
  applyLocaleToDocument,
  LOCALE_CONFIGS,
} from '../i18n/i18n';

interface LocaleContextType {
  locale: Locale;
  direction: Direction;
  isRTL: boolean;
  ready: boolean;
  switchLocale: (locale: Locale) => void;
}

const LocaleContext = createContext<LocaleContextType | undefined>(undefined);

/**
 * Provides locale/direction context to the entire app.
 *
 * On mount:
 *  1. Detects the locale from localStorage → browser → default (Arabic).
 *  2. Loads the matching translation dictionary.
 *  3. Applies `dir` and `lang` attributes to <html>.
 *
 * SRS §5: "Language switch must not corrupt or alter stored clinical data."
 * This context only affects UI rendering — it never touches any data in
 * localStorage other than `opensylab_locale`, and never mutates API payloads.
 */
export const LocaleProvider = ({ children }: { children: ReactNode }) => {
  const [locale, setLocale] = useState<Locale>(() => detectLocale());
  const [ready, setReady] = useState(false);

  // Load translations and apply document attributes on locale change
  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      await loadTranslations(locale);
      if (cancelled) return;

      const config = LOCALE_CONFIGS[locale];
      applyLocaleToDocument(config);
      setReady(true);
    };

    init();
    return () => { cancelled = true; };
  }, [locale]);

  const switchLocale = useCallback((newLocale: Locale) => {
    if (newLocale === locale) return;
    setReady(false); // show brief loading while translations load
    saveLocale(newLocale);
    setLocale(newLocale);
  }, [locale]);

  const direction = LOCALE_CONFIGS[locale].direction;

  return (
    <LocaleContext.Provider
      value={{
        locale,
        direction,
        isRTL: direction === 'rtl',
        ready,
        switchLocale,
      }}
    >
      {ready ? children : null}
    </LocaleContext.Provider>
  );
};

export const useLocale = (): LocaleContextType => {
  const context = useContext(LocaleContext);
  if (context === undefined) {
    throw new Error('useLocale must be used within a LocaleProvider');
  }
  return context;
};
