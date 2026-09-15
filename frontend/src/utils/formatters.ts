export const formatDate = (date: string | number | Date) => {
  if (!date) return '';
  const d = new Date(date);
  return isNaN(d.getTime()) ? String(date) : d.toLocaleDateString();
};

export const formatCurrency = (amount: number, currency = 'USD') => {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
  }).format(amount);
};
