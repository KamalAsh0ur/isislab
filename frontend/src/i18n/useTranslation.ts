import { useCallback } from 'react';
import { useLocale } from '../context/LocaleContext';
import { t as translate } from './i18n';

/**
 * React hook for accessing translations.
 *
 * Usage:
 *   const { t, locale, direction, isRTL } = useTranslation();
 *   return <h1>{t('dashboard.title')}</h1>;
 *
 * The `t` function returned here is referentially stable per locale change
 * (it wraps the module-level `t()` which reads from the current loaded dict).
 */
export function useTranslation() {
  const { locale, direction, switchLocale } = useLocale();

  // `translate` reads from the module-level loaded dictionary, which is
  // updated whenever LocaleContext switches the language. We wrap it in
  // useCallback keyed on `locale` so consumers re-render on language change
  // but don't get a new function reference on every render.
  const t = useCallback(
    (key: string): string => translate(key),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [locale]
  );

  return {
    t,
    locale,
    direction,
    isRTL: direction === 'rtl',
    switchLocale,
  };
}
