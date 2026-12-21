// Focused re-check after the 1a overflow fixes (2026-11-07).
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const PAGES = [
  ['price-ranges', '/research/ontario-price-ranges'],
  ['deposit-tracker', '/research/ontario-deposit-tracker'],
  ['developer-branthaven', '/developers/branthaven'],
  ['developer-mattamy', '/developers/mattamy-homes'],
];
(async () => {
  const browser = await chromium.launch();
  for (const [name, path] of PAGES) {
    for (const width of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await page.goto(BASE + path, { waitUntil: 'networkidle', timeout: 60000 });
      await page.evaluate(async () => {
        const h = document.documentElement.scrollHeight;
        for (let y = 0; y <= h; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 100)); }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(1500);
      const info = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const overflow = document.documentElement.scrollWidth - vw;
        const pastEdge = [...document.querySelectorAll('body *')].map((el) => {
          const r = el.getBoundingClientRect();
          return { tag: el.tagName, cls: (el.className?.baseVal ?? el.className ?? '').toString().slice(0, 50), right: Math.round(r.right) };
        }).filter((e) => e.right > vw + 1).sort((a, b) => b.right - a.right).slice(0, 3);
        return { overflow, pastEdge, h1: document.querySelectorAll('h1').length };
      });
      console.log(`${name} @${width}px | overflow=${info.overflow}px | H1=${info.h1} | pastEdge=${JSON.stringify(info.pastEdge)}`);
      await page.close();
    }
  }
  await browser.close();
  console.log('DONE');
})();
