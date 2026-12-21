#!/usr/bin/env node
// SEO Phase 1a local verification (2026-11-07). Renders the identical local
// production build (http://localhost:3100) in Playwright Chromium and
// reports, per page: HTTP status, H1 count, images loaded (naturalWidth>0),
// console errors, failed requests, horizontal overflow at 390px.
const { chromium } = require('playwright');

const BASE = 'http://localhost:3100';
const PAGES = [
  ['homepage', '/'],
  ['directory', '/directory'],
  ['detail-seatonville', '/directory/c21-7ac63c05-0dd3-4d1c-8ef9-e44c92b6c738'],
  ['detail-sunstone', '/directory/c21-d862de82-da0c-453f-87c4-dfd3804d6db7'],
  ['price-ranges', '/research/ontario-price-ranges'],
  ['deposit-tracker', '/research/ontario-deposit-tracker'],
  ['blogs', '/blogs'],
  ['developer-branthaven', '/developers/branthaven'],
  ['not-found', '/this-page-does-not-exist-1a'],
  ['directory-q', '/directory?q=brampton'],
];

(async () => {
  const browser = await chromium.launch();
  const results = [];
  for (const [name, path] of PAGES) {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      const failedReqs = [];
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });
      page.on('pageerror', (e) => errors.push('pageerror: ' + String(e).slice(0, 160)));
      page.on('requestfailed', (r) => failedReqs.push(r.url().slice(0, 120) + ' :: ' + (r.failure()?.errorText || '')));
      page.on('response', (r) => { if (r.status() >= 400) failedReqs.push(r.url().slice(0, 120) + ' :: HTTP ' + r.status()); });
      let status = 0;
      try {
        const resp = await page.goto(BASE + path, { waitUntil: 'networkidle', timeout: 60000 });
        status = resp ? resp.status() : 0;
        // Scroll through the page to trigger lazy-loaded images, then back up.
        await page.evaluate(async () => {
          const h = document.documentElement.scrollHeight;
          for (let y = 0; y <= h; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
          window.scrollTo(0, 0);
        });
        await page.waitForTimeout(2500);
      } catch (e) {
        errors.push('goto failed: ' + String(e).slice(0, 160));
      }
      const info = await page.evaluate(() => {
        const imgs = [...document.images].map((im) => ({
          src: (im.currentSrc || im.src || '').slice(0, 110),
          ok: im.complete && im.naturalWidth > 0,
          w: im.naturalWidth,
        }));
        const h1s = [...document.querySelectorAll('h1')].map((h) => h.textContent.trim().slice(0, 60));
        const robots = document.querySelector('meta[name="robots"]')?.getAttribute('content') || null;
        const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
        // Widest elements at 390px, for overflow diagnosis.
        let widest = [];
        if (window.innerWidth <= 400) {
          const vw = document.documentElement.clientWidth;
          widest = [...document.querySelectorAll('body *')].map((el) => {
            const r = el.getBoundingClientRect();
            return { tag: el.tagName, cls: (el.className?.baseVal ?? el.className ?? '').toString().slice(0, 60), w: Math.round(r.width), x: Math.round(r.left) };
          }).filter((e) => e.w > vw + 1).sort((a, b) => b.w - a.w).slice(0, 5);
        }
        return { h1s, imgs, robots, overflow, widest };
      }).catch((e) => ({ h1s: [], imgs: [], robots: null, overflow: -1, widest: [], evalError: String(e).slice(0, 120) }));
      const badImgs = info.imgs.filter((i) => !i.ok);
      results.push({ name, width, status, h1: info.h1s.length, h1text: info.h1s, imgs: info.imgs.length, badImgs, robots: info.robots, overflow: info.overflow, widest: info.widest || [], errors, failedReqs: failedReqs.slice(0, 8) });
      await page.screenshot({ path: `/tmp/findle-1a-verify/${name}-${width}.png`, fullPage: false }).catch(() => {});
      await page.close();
    }
  }
  await browser.close();
  for (const r of results) {
    console.log(`\n== ${r.name} @${r.width}px | HTTP ${r.status} | H1=${r.h1} ${JSON.stringify(r.h1text)} | imgs ${r.imgs - r.badImgs.length}/${r.imgs} ok | robots=${r.robots} | overflow=${r.overflow}px`);
    if (r.badImgs.length) console.log('   BROKEN IMGS: ' + JSON.stringify(r.badImgs.slice(0, 5)));
    if (r.widest && r.widest.length) console.log('   WIDEST: ' + JSON.stringify(r.widest));
    if (r.errors.length) console.log('   CONSOLE ERRORS: ' + JSON.stringify([...new Set(r.errors)].slice(0, 5)));
    if (r.failedReqs.length) console.log('   FAILED REQS: ' + JSON.stringify([...new Set(r.failedReqs)].slice(0, 8)));
  }
  console.log('\nDONE');
})();
