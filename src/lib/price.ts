import type { Lang } from '~/i18n/utils';
import { useT } from '~/i18n/utils';

export interface PriceRowData {
  sort: number;
  price: number | null;
  price_from: number | null;
  price_to: number | null;
  i18n: Record<Lang, { name: string; title: string; description: string; note: string }>;
}

const nf = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 });

export interface FormattedPrice {
  /** «80–200», «500» або текст («За аналізом», «Договірна») */
  value: string;
  /** «грн/кг» або '' для текстових значень */
  unit: string;
  isNumeric: boolean;
  min?: number;
  max?: number;
}

/**
 * Ціна позиції прайсу:
 *   price            → «500 грн/кг»
 *   price_from–to    → «80–200 грн/кг»
 *   нічого           → note / description / «Договірна»
 */
export function formatPrice(row: PriceRowData, lang: Lang): FormattedPrice {
  const t = useT(lang);
  const unit = t('common.perKg');
  if (row.price !== null)
    return { value: nf.format(row.price), unit, isNumeric: true, min: row.price, max: row.price };
  const { price_from: a, price_to: b } = row;
  if (a !== null && b !== null) {
    return a === b
      ? { value: nf.format(a), unit, isNumeric: true, min: a, max: a }
      : { value: `${nf.format(a)}–${nf.format(b)}`, unit, isNumeric: true, min: a, max: b };
  }
  if (a !== null)
    return { value: `${lang === 'uk' ? 'від' : 'от'} ${nf.format(a)}`, unit, isNumeric: true, min: a };
  if (b !== null)
    return { value: `${lang === 'uk' ? 'до' : 'до'} ${nf.format(b)}`, unit, isNumeric: true, max: b };
  const txt = row.i18n[lang].note.trim() || row.i18n[lang].description.trim() || t('common.negotiable');
  return { value: txt, unit: '', isNumeric: false };
}

export const priceText = (row: PriceRowData, lang: Lang) => {
  const p = formatPrice(row, lang);
  return p.unit ? `${p.value} ${p.unit}` : p.value;
};

/** «2026-11-23» → «23.11.2026» */
export const formatDate = (iso: string) => {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
};
