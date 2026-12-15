import type { Lang } from '~/i18n/utils';
import { localizePath } from '~/i18n/utils';
import { plainText } from './sanitize';

export const SITE_URL = 'https://resurskabel.com.ua';

export interface Alternates {
  uk: string;
  ru: string;
}

/** Шляхи сторінки обома мовами (path — без мовного префікса, напр. '/price'). */
export const alternatesFor = (path: string): Alternates => ({
  uk: localizePath(path, 'uk'),
  ru: localizePath(path, 'ru'),
});

export const absUrl = (path: string) => SITE_URL + path;

/** Декодування HTML-сутностей у title/description з JSON (&#039; тощо). */
export const cleanMeta = (s: string) => plainText(s).replace(/\s+/g, ' ').trim();

/** Обрізання description до ~160 символів по межі слова. */
export function clampDescription(s: string, max = 160): string {
  const t = cleanMeta(s);
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:–—-]$/, '') + '…';
}

/** Title з назвою бренду (якщо її ще немає). */
export function withBrand(title: string, brand = 'Ресурс Кабель'): string {
  const t = cleanMeta(title);
  return t.includes(brand) ? t : `${t} | ${brand}`;
}

export const langOf = (l: string): Lang => (l === 'ru' ? 'ru' : 'uk');
