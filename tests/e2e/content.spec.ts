import { test, expect } from '@playwright/test';

/** Блок G: непідтверджені твердження прибрано, юридичні сторінки без чужих реквізитів. */
const PAGES = [
  '/',
  '/about',
  '/faq',
  '/contacts',
  '/ru/faq',
  '/products/mashina-dlya-pererabotki-avtomobilnyh-provodov-v-x20-200-300-kgch',
  '/products/v-c06-mashina-dlya-granulirovaniya-medi-80-120-kgch',
];
const BANNED = [
  /24\s*\/\s*7/,
  /99[.,]9/,
  /1\s*[-–]\s*2\s*(годин|часов)/,
  /(з|с) 2014/,
  /Web Platinum/,
  /NYSE/,
  /Alt (зображення|изображения)/,
];

test.describe('Контент без непідтверджених тверджень', () => {
  for (const path of PAGES) {
    test(`немає заборонених фраз: ${path}`, async ({ page }) => {
      await page.goto(path);
      const html = await page.content();
      for (const re of BANNED) expect(html, String(re)).not.toMatch(re);
    });
  }

  test('умови: плашка «Документ оновлюється», поки немає реквізитів', async ({ page }) => {
    await page.goto('/terms');
    await expect(page.getByText('Документ оновлюється')).toBeVisible();
    await page.goto('/ru/terms');
    await expect(page.getByText('Документ обновляется')).toBeVisible();
  });

  test('політика cookies: лише реальні cookie, без «продовжуючи користуватися»', async ({ page }) => {
    await page.goto('/cookies-terms');
    const main = page.locator('main');
    await expect(main).toContainText('_ga_*');
    await expect(main).toContainText('rk-consent');
    await expect(main).not.toContainText('продовжуючи');
    await expect(main).not.toContainText('pcom-');
  });
});
