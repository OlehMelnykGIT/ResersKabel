/**
 * Мапінг шляхів зображень старого сайту на файли в assets/legacy/ для astro:assets.
 *
 *   /storage/images/large/products/x.png            → assets/legacy/storage/images/large/products/x.png
 *   images/pages/main-02.webp                       → assets/legacy/images/pages/main-02.webp
 *   https://resurskabel.com.ua/storage/…            → те саме
 *
 * Якщо файл не знайдено — збірка падає (крім відомих відсутніх файлів).
 */
import type { ImageMetadata } from 'astro';

const files = import.meta.glob<ImageMetadata>('/assets/legacy/**/*.{png,jpg,jpeg,webp,PNG,JPG,JPEG,WEBP}', {
  eager: true,
  import: 'default',
});

/** NFC: імена файлів на macOS можуть бути в NFD (й, ї), а шляхи в JSON — у NFC. */
const index = new Map<string, ImageMetadata>(
  Object.entries(files).map(([k, v]) => [k.replace(/^\/assets\/legacy\//, '').normalize('NFC'), v]),
);

/** Файли, на які посилається старий HTML, але яких не було і на старому сайті. */
const KNOWN_MISSING = new Set(['images/pages/goods-1.webp']);

export function legacyKey(path: string): string {
  let p = path.trim();
  try {
    p = decodeURI(p);
  } catch {
    /* залишаємо як є */
  }
  return p
    .replace(/^https?:\/\/(www\.)?resurskabel\.com\.ua/i, '')
    .replace(/^\.?\/+/, '')
    .replace(/[?#].*$/, '')
    .normalize('NFC');
}

export function resolveLegacyImage(path: string): ImageMetadata;
export function resolveLegacyImage(path: string, opts: { optional: true }): ImageMetadata | undefined;
export function resolveLegacyImage(path: string, opts?: { optional: true }): ImageMetadata | undefined {
  const key = legacyKey(path);
  const img = index.get(key);
  if (img) return img;
  if (KNOWN_MISSING.has(key) || opts?.optional) return undefined;
  throw new Error(`resolveLegacyImage: файл «${path}» не знайдено в assets/legacy/`);
}

/** Безпечний варіант для HTML зі старого сайту: відсутні файли пропускаються. */
export const tryLegacyImage = (path: string | undefined | null) =>
  path ? resolveLegacyImage(path, { optional: true }) : undefined;
