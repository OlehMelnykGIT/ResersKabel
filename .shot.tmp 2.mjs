import { chromium, devices } from '@playwright/test';
const [, , out, ...paths] = process.argv;
const b = await chromium.launch({ channel: 'chrome' });
for (const [name, opts] of [['m', devices['Pixel 7']], ['d', { viewport: { width: 1440, height: 900 } }]]) {
  const ctx = await b.newContext(opts);
  const p = await ctx.newPage();
  for (const path of paths) {
    await p.goto('http://localhost:4330' + path, { waitUntil: 'networkidle' });
    await p.evaluate(() => document.querySelectorAll('.reveal').forEach((e) => e.classList.add('is-visible', 'in')));
    await p.addStyleTag({ content: '.reveal{opacity:1!important;transform:none!important}' });
    await p.screenshot({ path: `${out}/${name}${path.replace(/\//g, '_')}.png`, fullPage: true });
  }
  await ctx.close();
}
await b.close();
