import { CartItem, CartResponse } from '../../shared/models/cart.models';
import { buildCanonicalUrl } from '../config/site-settings.config';
import { TranslationKey } from '../i18n/dictionary.en';
import { formatEgpPrice } from './price';

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;
/** Optional colour formatter (e.g. Arabic name plus the stored name). */
type ColourLabel = (colour: string) => string;
type Language = 'en' | 'ar';

export interface WhatsAppOrderLine {
  productId: number;
  productName: string;
  productSlug?: string | null;
  color?: string | null;
  size?: string | null;
  quantity: number;
  unitPrice: number;
}

/** Public product URL: slug route when known, otherwise the id route. */
export const buildProductUrl = (productId: number, slug?: string | null): string =>
  buildCanonicalUrl(slug?.trim() ? `/product/${encodeURIComponent(slug.trim())}` : `/details/${productId}`);

const buildLine = (
  line: WhatsAppOrderLine,
  index: number | null,
  t: Translate,
  language: Language,
  colourLabel: ColourLabel,
): string => {
  const lines = [index === null ? `• ${line.productName}` : `${index + 1}. ${line.productName}`];

  if (line.color?.trim()) {
    lines.push(`${t('wa.colour')}: ${colourLabel(line.color.trim())}`);
  }

  if (line.size?.trim()) {
    lines.push(`${t('wa.size')}: ${line.size.trim()}`);
  }

  lines.push(`${t('wa.quantity')}: ${line.quantity}`);
  lines.push(`${t('wa.unitPrice')}: ${formatEgpPrice(line.unitPrice, language)}`);
  lines.push(`${t('wa.subtotal')}: ${formatEgpPrice(line.unitPrice * line.quantity, language)}`);
  lines.push(`${t('wa.link')}: ${buildProductUrl(line.productId, line.productSlug)}`);

  return lines.join('\n');
};

const finish = (sections: string[], notes: string | null | undefined, t: Translate): string => {
  const trimmedNotes = notes?.trim();
  if (trimmedNotes) {
    sections.push('', `${t('wa.notes')}: ${trimmedNotes}`);
  }

  sections.push('', t('wa.thanks'));
  return sections.join('\n');
};

/** Message for one piece ordered directly from the product page. */
export const buildSingleItemOrderMessage = (
  line: WhatsAppOrderLine,
  t: Translate,
  language: Language,
  notes?: string | null,
  colourLabel: ColourLabel = (colour) => colour,
): string =>
  finish(
    [
      t('wa.greeting'),
      '',
      t('wa.introSingle'),
      '',
      buildLine(line, null, t, language, colourLabel),
      '',
      `${t('wa.total')}: ${formatEgpPrice(line.unitPrice * line.quantity, language)}`,
    ],
    notes,
    t,
  );

const toLine = (item: CartItem): WhatsAppOrderLine => ({
  productId: item.productId,
  productName: item.productName,
  productSlug: item.productSlug,
  color: item.color,
  size: item.size,
  quantity: item.quantity,
  unitPrice: item.unitPrice,
});

/** Message for the whole bag ("Order all via WhatsApp"). */
export const buildCartOrderMessage = (
  cart: CartResponse,
  notes: string | null | undefined,
  t: Translate,
  language: Language,
  colourLabel: ColourLabel = (colour) => colour,
): string => {
  const total = cart.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  return finish(
    [
      t('wa.greeting'),
      '',
      t('wa.introCart'),
      '',
      cart.items.map((item, index) => buildLine(toLine(item), index, t, language, colourLabel)).join('\n\n'),
      '',
      `${t('wa.total')}: ${formatEgpPrice(total, language)}`,
    ],
    notes,
    t,
  );
};
