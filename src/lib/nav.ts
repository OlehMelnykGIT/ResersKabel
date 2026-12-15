import { getCollection } from 'astro:content';
import type { Lang } from '~/i18n/utils';
import { normalizeHref } from './sanitize';

export interface NavItem {
  name: string;
  href: string;
  children: NavItem[];
}

/** Головне меню з content/menu.json; посилання нормалізуються (у старому меню був відносний `ru/service/…`). */
export async function getNav(lang: Lang): Promise<NavItem[]> {
  const rows = (await getCollection('menu')).map((e) => e.data);
  const make = (parent: number): NavItem[] =>
    rows
      .filter((r) => r.parent_id === parent)
      .sort((a, b) => a.sort - b.sort || Number(a.id) - Number(b.id))
      .map((r) => ({
        name: r.i18n[lang].name,
        href: r.i18n[lang].link === '#' ? '#' : normalizeHref(r.i18n[lang].link, lang),
        children: make(Number(r.id)),
      }));
  return make(0);
}
