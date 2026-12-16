/**
 * Форматування цін. Чистий модуль без залежностей від Astro: його ж використовує
 * браузерний оновлювач цін (src/scripts/prices-live.ts), щоб текст збігався до символу.
 */
import type { PriceItem } from './prices-schema';

type Lang = 'uk' | 'ru';

const LABELS = {
  uk: { unit: 'грн/кг', from: 'від', to: 'до', negotiable: 'Договірна' },
  ru: { unit: 'грн/кг', from: 'от', to: 'до', negotiable: 'Договорная' },
} as const;

const nf = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 });

export type PriceLike = Pick<PriceItem, 'price' | 'price_from' | 'price_to' | 'note'>;

export interface FormattedPrice {
  /** «80–200», «500», «від 20» або текст («За аналізом», «Договірна») */
  value: string;
  /** «грн/кг» або '' для текстових значень */
  unit: string;
  isNumeric: boolean;
  min?: number;
  max?: number;
}

/**
 * Ціна позиції:
 *   ціна             → «500 грн/кг»
 *   ціна_від–ціна_до → «80–200 грн/кг»
 *   нічого           → примітка або «Договірна»
 */
export function formatPrice(row: PriceLike, lang: Lang): FormattedPrice {
  const L = LABELS[lang];
  const unit = L.unit;
  if (row.price !== null)
    return { value: nf.format(row.price), unit, isNumeric: true, min: row.price, max: row.price };
  const { price_from: a, price_to: b } = row;
  if (a !== null && b !== null) {
    return a === b
      ? { value: nf.format(a), unit, isNumeric: true, min: a, max: a }
      : { value: `${nf.format(a)}–${nf.format(b)}`, unit, isNumeric: true, min: a, max: b };
  }
  if (a !== null) return { value: `${L.from} ${nf.format(a)}`, unit, isNumeric: true, min: a };
  if (b !== null) return { value: `${L.to} ${nf.format(b)}`, unit, isNumeric: true, max: b };
  return { value: row.note[lang] || L.negotiable, unit: '', isNumeric: false };
}

export const priceText = (row: PriceLike, lang: Lang) => {
  const p = formatPrice(row, lang);
  return p.unit ? `${p.value} ${p.unit}` : p.value;
};

/** Найменша числова ціна серед позицій (для «від N грн/кг» на картках послуг). */
export function minPrice(rows: PriceLike[]): number | undefined {
  const mins = rows
    .map((r) => r.price ?? r.price_from ?? r.price_to)
    .filter((n): n is number => typeof n === 'number');
  return mins.length ? Math.min(...mins) : undefined;
}

export const formatNumber = (n: number) => nf.format(n);

/** «2026-11-23» → «23.11.2026» */
export const formatDate = (iso: string) => {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
};
