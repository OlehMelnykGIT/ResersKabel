/**
 * Єдине джерело правил 301-редіректів (використовують build-htaccess.ts і check-urls.ts).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const json = <T>(f: string): T => JSON.parse(readFileSync(join(ROOT, 'content', f), 'utf8')) as T;

export interface Redirect {
  /** Регулярний вираз для шляху БЕЗ початкового слеша (як у RewriteRule у .htaccess) */
  pattern: string;
  /** Куди вести (абсолютний шлях; $1… — групи з pattern) */
  target: string;
  note: string;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CATALOG = '/categories/recycle-cable-equipment';

export function buildRedirects(): Redirect[] {
  const out: Redirect[] = [];
  const seen = new Set<string>();
  const add = (from: string, to: string, note: string) => {
    const pattern = `^${esc(from)}/?$`;
    if (seen.has(pattern)) return;
    seen.add(pattern);
    out.push({ pattern, target: to, note });
  };

  // 0. Старі «категорії прайсу» → /price (ключі виду `kabel` стосувалися сегмента categories/{slug})
  const priceCats = ['kabel', 'kolorovyy-metal', 'elektrodvyhuny', 'transformatory'];
  out.push({
    pattern: `^categories/(?:${priceCats.join('|')}|price-[a-z0-9-]+)/?$`,
    target: '/price',
    note: 'старі категорії прайсу → прайс',
  });
  out.push({
    pattern: `^ru/categories/(?:${priceCats.join('|')}|price-[a-z0-9-]+)/?$`,
    target: '/ru/price',
    note: 'старі категорії прайсу (ru) → прайс',
  });
  // categories/obladnannya — категорія обладнання (так було і в старих редіректах)
  add('categories/obladnannya', CATALOG, 'стара категорія обладнання');
  add('ru/categories/obladnannya', `/ru${CATALOG}`, 'стара категорія обладнання (ru)');

  // 1. Існуючі редіректи старого сайту (content/legacy_urls.json)
  const legacy = json<{ existing_redirects_old_to_new: Record<string, string> }>('legacy_urls.json');
  for (const [from, to] of Object.entries(legacy.existing_redirects_old_to_new)) {
    if (!from.includes('/')) {
      // Ключ-категорія без сегмента: kabel, obladnannya…
      const target = priceCats.includes(from) ? '/price' : `/${to.replace(/^\/+/, '')}`;
      add(from, target, `старий редірект ${from} → ${to}`);
      add(`ru/${from}`, `/ru${target}`, `старий редірект ru/${from}`);
      continue;
    }
    add(from, `/${to.replace(/^\/+/, '')}`, `старий редірект ${from} → ${to}`);
    if (!from.startsWith('ru/') && !to.startsWith('ru/')) {
      add(`ru/${from}`, `/ru/${to.replace(/^\/+/, '')}`, `старий редірект (ru) ${from} → ${to}`);
    }
  }

  // 2. Неопубліковані машини → каталог
  const products = json<{ slug: string; is_published: boolean }[]>('products.json');
  for (const p of products.filter((x) => !x.is_published)) {
    add(`products/${p.slug}`, CATALOG, 'неопублікований товар');
    add(`ru/products/${p.slug}`, `/ru${CATALOG}`, 'неопублікований товар (ru)');
  }

  // 3. Старі «товари-кабелі» → відповідна послуга
  const byPrefix: [string, string][] = [
    ['kabel', '/service/pryiom-kabeliu'],
    ['provod', '/service/pryiom-kabeliu'],
    ['elektrodvyhun', '/service/pryiom-elektrodvyhuniv'],
    ['dvyhun', '/service/pryiom-elektrodvyhuniv'],
    ['transformator', '/service/pryiom-transformatoriv'],
  ];
  for (const [prefix, target] of byPrefix) {
    out.push({
      pattern: `^products/${prefix}[a-z0-9-]*/?$`,
      target,
      note: `старі товари ${prefix}* → послуга`,
    });
    out.push({
      pattern: `^ru/products/${prefix}[a-z0-9-]*/?$`,
      target: `/ru${target}`,
      note: `старі товари ${prefix}* (ru)`,
    });
  }

  // 4. Карта сайту: старий сайт віддавав /sitemap.xml — його знає Search Console
  add('sitemap.xml', '/sitemap-index.xml', 'стара адреса карти сайту');

  // 5. Сторінка «всі послуги» більше не існує → головна
  add('services/all', '/', 'services/all → головна');
  add('ru/services/all', '/ru/', 'services/all (ru) → головна');
  add('services', '/', 'services → головна');
  add('ru/services', '/ru/', 'services (ru) → головна');

  return out;
}

/**
 * Інші товари, яких немає серед згенерованих сторінок → каталог.
 * У .htaccess це правило з умовою «файлу немає» (див. build-htaccess.ts).
 */
export const UNKNOWN_PRODUCT_FALLBACK = {
  pattern: '^(ru/)?products/[^/.]+/?$',
  target: `/$1${CATALOG.slice(1)}`,
};

/** Перевірка шляху на редірект (для check-urls). Повертає ціль або null. */
export function matchRedirect(
  path: string,
  rules = buildRedirects(),
): { target: string; note: string } | null {
  const p = path.replace(/^\/+/, '');
  for (const r of rules) {
    const m = p.match(new RegExp(r.pattern));
    if (m) return { target: r.target.replace(/\$(\d)/g, (_, i: string) => m[Number(i)] ?? ''), note: r.note };
  }
  return null;
}
