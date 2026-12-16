import { defineConfig, devices } from '@playwright/test';

/**
 * E2E-тести форми заявки. Запуск: `npm run test:e2e` (спершу `npm run build`).
 * Браузер — встановлений Google Chrome (channel: 'chrome'), окремо нічого не завантажується.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  fullyParallel: true,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4329', channel: 'chrome', locale: 'uk-UA' },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'], channel: 'chrome' } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 } } },
  ],
  webServer: {
    command: 'npx astro preview --port 4329',
    url: 'http://localhost:4329/',
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
