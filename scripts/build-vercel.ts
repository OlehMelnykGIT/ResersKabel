/**
 * Генерує vercel.json (прев'ю на Vercel) з ТИХ САМИХ правил, що й .htaccess (scripts/redirects.ts),
 * щоб редіректи не розходились.
 *
 *   tsx scripts/build-vercel.ts          — перезаписати vercel.json
 *   tsx scripts/build-vercel.ts --check  — перевірити, що закомічений vercel.json актуальний (у `npm run build`)
 *
 * Використовуються `routes` (а не redirects/cleanUrls): вони приймають ті самі регулярні вирази,
 * що й mod_rewrite, і мають фазу `filesystem` — так fallback «невідомий товар → каталог»
 * спрацьовує лише коли сторінки справді немає, як на Apache.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildRedirects, UNKNOWN_PRODUCT_FALLBACK } from './redirects';

const FILE = join(import.meta.dirname, '..', 'vercel.json');

/** Шаблон із redirects.ts (`^categories/…`) → шлях Vercel (`^/categories/…`) */
const src = (pattern: string) => `^/${pattern.replace(/^\^/, '')}`;
const redirect = (from: string, to: string) => ({ src: from, status: 301, headers: { Location: to } });

const routes = [
  // Заголовки для всіх відповідей; continue — правила нижче теж застосовуються
  {
    src: '^/(.*)$',
    headers: {
      // Прев'ю не індексується: канонічний сайт — resurskabel.com.ua
      'X-Robots-Tag': 'noindex, nofollow',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'SAMEORIGIN',
    },
    continue: true,
  },
  {
    src: '^/_astro/(.*)$',
    headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
    continue: true,
  },

  // Службові файли не віддаємо
  { src: '^/(\\.[^/]*|.*\\.(md|ts|log))$', status: 404, dest: '/404.html' },

  // Головна RU — канонічна адреса /ru/ (як на старому сайті й у .htaccess)
  redirect('^/ru$', '/ru/'),
  { src: '^/ru/$', dest: '/ru.html' },

  // /404 і /ru/404 — справжній статус 404
  { src: '^/ru/404/?$', status: 404, dest: '/ru/404.html' },
  { src: '^/404/?$', status: 404, dest: '/404.html' },

  // Пряме звернення до *.html → чиста адреса
  redirect('^/index\\.html$', '/'),
  redirect('^/ru\\.html$', '/ru/'),
  redirect('^/(.+)\\.html$', '/$1'),

  // 301-редіректи старого сайту
  ...buildRedirects().map((r) => redirect(src(r.pattern), r.target)),

  // Слеш у кінці → без слеша (крім /ru/)
  redirect('^/(?!ru/$)(.+)/$', '/$1'),

  { handle: 'filesystem' },

  // Нижче — лише якщо файлу немає. Чисті URL: /price → price.html
  { src: '^/(.+)$', dest: '/$1.html', check: true },
  // Інші неіснуючі товари → каталог обладнання
  redirect(src(UNKNOWN_PRODUCT_FALLBACK.pattern), UNKNOWN_PRODUCT_FALLBACK.target),
  // 404
  { src: '^/ru/.*$', status: 404, dest: '/ru/404.html' },
  { src: '^/.*$', status: 404, dest: '/404.html' },
];

const config = {
  $schema: 'https://openapi.vercel.sh/vercel.json',
  _comment: 'Згенеровано scripts/build-vercel.ts з scripts/redirects.ts — не редагуйте вручну.',
  framework: 'astro',
  buildCommand: 'npm run build:vercel',
  outputDirectory: 'dist',
  routes,
};

const json = `${JSON.stringify(config, null, 2)}\n`;

if (process.argv.includes('--check')) {
  const current = readFileSync(FILE, 'utf8');
  if (current !== json) {
    console.error(
      '✗ vercel.json застарів відносно scripts/redirects.ts — запустіть `npm run gen:vercel` і закомітьте.',
    );
    process.exit(1);
  }
  console.log(`✓ vercel.json актуальний (${routes.length} маршрутів)`);
} else {
  writeFileSync(FILE, json);
  console.log(`build-vercel: vercel.json (${routes.length} маршрутів)`);
}
