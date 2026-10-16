export const formatDate = (date: string | number | Date, locale: string = 'en-GB') => {
  if (!date) return '';
  const d = new Date(date);
  return isNaN(d.getTime()) ? String(date) : d.toLocaleDateString(locale);
};

/**
 * Formats a monetary amount into Egyptian Pound (EGP / ج.م).
 * Egyptian Pound is the standard laboratory financial currency.
 *
 * @param amount - Numerical monetary value
 * @param isRTLOrCurrency - Boolean for RTL layout (Arabic 'ج.م') or custom currency code string
 * @param currencyCode - Fallback currency code (defaults to 'EGP')
 */
export const formatCurrency = (
  amount: number,
  isRTLOrCurrency: boolean | string = false,
  currencyCode: string = 'EGP'
): string => {
  const num = Number(amount) || 0;
  const formattedNumber = num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  if (typeof isRTLOrCurrency === 'boolean') {
    return isRTLOrCurrency ? `${formattedNumber} ج.م` : `${formattedNumber} EGP`;
  }

  const isArabic = isRTLOrCurrency === 'ج.م' || currencyCode === 'ج.م';
  if (isArabic) {
    return `${formattedNumber} ج.م`;
  }
  return `${formattedNumber} ${isRTLOrCurrency || currencyCode}`;
};
