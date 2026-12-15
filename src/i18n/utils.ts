import uk from './uk.json';
import ru from './ru.json';

export const LANGS = ['uk', 'ru'] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = 'uk';

export const HTML_LANG: Record<Lang, string> = { uk: 'uk', ru: 'ru' };
export const OG_LOCALE: Record<Lang, string> = { uk: 'uk_UA', ru: 'ru_UA' };

const dictionaries = { uk, ru } as const;
export type Dict = typeof uk;

/**
 * Шлях з урахуванням мови. Усі внутрішні посилання — абсолютні від кореня.
 *   localizePath('/price', 'ru') → '/ru/price'
 *   localizePath('/', 'ru')      → '/ru/'   (канонічна головна RU — зі слешем, як на старому сайті)
 */
export function localizePath(path: string, lang: Lang): string {
  const clean = '/' + path.replace(/^\/+/, '').replace(/\/+$/, '');
  if (lang === DEFAULT_LANG) return clean;
  return clean === '/' ? '/ru/' : `/ru${clean}`;
}

/** Мова і «чистий» шлях з URL. */
export function splitPath(pathname: string): { lang: Lang; path: string } {
  const m = pathname.match(/^\/ru(\/.*)?$/);
  if (m) return { lang: 'ru', path: (m[1] ?? '/').replace(/\.html$/, '') || '/' };
  return { lang: 'uk', path: pathname.replace(/\.html$/, '') || '/' };
}

type Leaves<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];
export type TKey = Leaves<Dict>;

/** Перекладач UI-рядків. Ключ — шлях у uk.json/ru.json, напр. t('cta.call'). */
export function useT(lang: Lang) {
  const dict = dictionaries[lang] as unknown as Record<string, unknown>;
  return (key: TKey, vars?: Record<string, string | number>): string => {
    const val = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], dict);
    if (typeof val !== 'string') throw new Error(`i18n: немає ключа «${key}» для мови ${lang}`);
    return vars ? val.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`)) : val;
  };
}

export const otherLang = (lang: Lang): Lang => (lang === 'uk' ? 'ru' : 'uk');
