const egpPriceFormatter = new Intl.NumberFormat('en-EG', {
  maximumFractionDigits: 0,
});

/**
 * Formats an EGP amount. Western digits are kept in both languages for clarity;
 * Arabic places the currency label after the amount (e.g. "4,500 ج.م").
 */
export const formatEgpPrice = (
  value: number | null | undefined,
  language: 'en' | 'ar' = 'en',
): string => {
  const amount =
    typeof value !== 'number' || Number.isNaN(value) ? '—' : egpPriceFormatter.format(value);

  return language === 'ar' ? `${amount} ج.م` : `EGP ${amount}`;
};
