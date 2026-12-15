/**
 * Генерує брендові файли з логотипа старого сайту:
 *   src/assets/og-default.png  — OG-зображення 1200×630 (графіт, мідні «жили», логотип)
 *   public/favicon-*.png, apple-touch-icon.png — з assets/legacy/images/favicon
 * Запуск: node scripts/make-brand-assets.mjs
 */
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const legacy = (p) => path.join(ROOT, 'assets/legacy', p);

// OG 1200×630
const W = 1200;
const H = 630;
const bg = Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <radialGradient id="g" cx="78%" cy="30%" r="70%">
      <stop offset="0" stop-color="#2A2F36"/><stop offset="1" stop-color="#121417"/>
    </radialGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
  <g fill="none">
    <path d="M0 470 C300 470 360 560 660 560 S1040 500 1200 500" stroke="#C8743A" stroke-width="3"/>
    <path d="M0 490 C300 490 360 580 660 580 S1040 520 1200 520" stroke="#E9B48A" stroke-width="2" opacity=".7"/>
    <path d="M0 510 C300 510 360 600 660 600 S1040 540 1200 540" stroke="#8A949E" stroke-width="2" opacity=".5"/>
  </g>
  <rect x="80" y="96" width="64" height="4" rx="2" fill="#C8743A"/>
  <text x="80" y="300" font-family="Arial, Helvetica, sans-serif" font-size="64" font-weight="700" fill="#FFFFFF">Прийом і переробка</text>
  <text x="80" y="380" font-family="Arial, Helvetica, sans-serif" font-size="64" font-weight="700" fill="#FFFFFF">кабелю та металів</text>
  <text x="80" y="440" font-family="Arial, Helvetica, sans-serif" font-size="30" fill="#E9B48A">resurskabel.com.ua</text>
</svg>`);
const logo = await sharp(legacy('images/logo/resourse-kabel-512.webp')).resize(150, 150).png().toBuffer();
await sharp(bg)
  .composite([{ input: logo, left: W - 80 - 150, top: 80 }])
  .png({ compressionLevel: 9 })
  .toFile(path.join(ROOT, 'src/assets/og-default.png'));

// Favicons
for (const s of [16, 32, 48, 96, 144, 192]) {
  fs.copyFileSync(
    legacy(`images/favicon/favicon-${s}x${s}.png`),
    path.join(ROOT, `public/favicon-${s}x${s}.png`),
  );
}
await sharp(legacy('images/favicon/favicon-192x192.png'))
  .resize(180, 180)
  .png()
  .toFile(path.join(ROOT, 'public/apple-touch-icon.png'));
await sharp(legacy('images/logo/resourse-kabel-512.webp'))
  .resize(512, 512)
  .png()
  .toFile(path.join(ROOT, 'public/icon-512.png'));
await sharp(legacy('images/favicon/favicon-48x48.png'))
  .resize(32, 32)
  .toFormat('png')
  .toFile(path.join(ROOT, 'public/favicon.png'));
fs.copyFileSync(path.join(ROOT, 'public/favicon-48x48.png'), path.join(ROOT, 'public/favicon.ico.png'));
console.log('brand assets: OK');
