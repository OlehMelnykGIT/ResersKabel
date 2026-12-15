/**
 * Доступ до контенту (Content Collections) з урахуванням мови.
 */
import { getCollection, getEntry, type CollectionEntry } from 'astro:content';
import type { Lang } from '~/i18n/utils';
import { localizePath } from '~/i18n/utils';
import { plainText } from './sanitize';

export type Site = CollectionEntry<'site'>['data'];
export type Service = CollectionEntry<'services'>['data'];
export type Product = CollectionEntry<'products'>['data'];
export type PageData = CollectionEntry<'pages'>['data'];
export type Hero = CollectionEntry<'heroes'>['data'];

export async function getSite(): Promise<Site> {
  const e = await getEntry('site', 'site');
  if (!e) throw new Error('content/site.json не завантажено');
  return e.data;
}

const bySort = <T extends { sort: number }>(a: T, b: T) => a.sort - b.sort;

export async function getServices(): Promise<Service[]> {
  return (await getCollection('services', (e) => e.data.is_published)).map((e) => e.data).sort(bySort);
}

export async function getService(slug: string): Promise<Service> {
  const e = await getEntry('services', slug);
  if (!e) throw new Error(`Послугу ${slug} не знайдено`);
  return e.data;
}

/** Лише опубліковані машини (is_published: false — не показуються і не генеруються). */
export async function getProducts(): Promise<Product[]> {
  return (await getCollection('products', (e) => e.data.is_published)).map((e) => e.data).sort(bySort);
}

export async function getPage(slug: string): Promise<PageData> {
  const e = await getEntry('pages', slug);
  if (!e) throw new Error(`Сторінку ${slug} не знайдено в pages.json`);
  return e.data;
}

export async function getHero(url: string): Promise<Hero | undefined> {
  return (await getEntry('heroes', url))?.data;
}

export async function getFaqs() {
  return (await getCollection('faqs', (e) => e.data.active)).map((e) => e.data).sort(bySort);
}

export async function getEquipmentCategory() {
  const e = await getEntry('productCategories', 'recycle-cable-equipment');
  if (!e) throw new Error('Категорію recycle-cable-equipment не знайдено');
  return e.data;
}

/* ------------------------------------------------------------- шляхи */
export const servicePath = (slug: string, lang: Lang) => localizePath(`/service/${slug}`, lang);
export const productPath = (slug: string, lang: Lang) => localizePath(`/products/${slug}`, lang);
export const catalogPath = (lang: Lang) => localizePath('/categories/recycle-cable-equipment', lang);

/* --------------------------------------------------------- контакти */
export const telHref = (phone: string) => `tel:+${phone.replace(/\D/g, '')}`;
export const viberHref = (num: string) => `viber://chat?number=%2B${num.replace(/\D/g, '')}`;
export const whatsappHref = (num: string) => `https://wa.me/${num.replace(/\D/g, '')}`;
/** Telegram у старому site.json був записаний як «/resurskabel» — нормалізуємо до https://t.me/… */
export const telegramHref = (v: string) => (v.startsWith('http') ? v : `https://t.me/${v.replace(/^\/+/, '')}`);

/* -------------------------------------------------------- допоміжне */
export const shortText = (html: string) => plainText(html);

/** Продуктивність з назви/опису машини: «640–960 КГ/ДЕНЬ», «200 кг/год». */
export function productPerformance(p: Product, lang: Lang): string | undefined {
  const name = p.i18n[lang].name;
  const day = name.match(/(\d[\d\s]*[–-]\s*\d[\d\s]*)\s*(КГ|кг)\s*\/\s*(ДЕНЬ|день)/);
  const text = plainText(p.i18n[lang].short_description);
  const hour = text.match(/(\d[\d,]*(?:\s*[–-]\s*\d[\d,]*)?)\s*кг\s*\/\s*(год|ч)\b/);
  const parts: string[] = [];
  if (hour) parts.push(`${hour[1]!.replace(/\s+/g, '')} кг/${hour[2]}`);
  if (day) parts.push(`${day[1]!.replace(/\s+/g, '')} кг/${lang === 'uk' ? 'день' : 'день'}`);
  return parts.length ? parts.join(' · ') : undefined;
}

/** Коротка назва машини без продуктивності: «Машина для переробки проводів V-C06». */
export const productShortName = (p: Product, lang: Lang) =>
  p.i18n[lang].name
    .replace(/,?\s*\d[\d\s]*[–-]\s*\d[\d\s]*\s*(КГ|кг)\s*\/\s*(ДЕНЬ|день)\s*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

/**
 * Description сторінки: з JSON, а якщо там порожньо — зі згенерованих (content/seo_descriptions.json).
 * key: 'page:price', 'service:<slug>', 'product:<slug>'.
 */
export async function descriptionFor(key: string, lang: Lang, fromContent: string): Promise<string> {
  if (fromContent.trim()) return fromContent;
  const e = await getEntry('seoDescriptions', key);
  if (!e) throw new Error(`Немає description для ${key}: заповніть у JSON або content/seo_descriptions.json`);
  return e.data[lang];
}
