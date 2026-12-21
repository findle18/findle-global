// Contact-form browser test (local production build, localhost:3100).
// Synthetic data only. Run: node scripts/test-contact-form.js
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  const results = [];
  try {
    // --- Desktop: happy path ---
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto('http://localhost:3100/contact', { waitUntil: 'networkidle' });
    results.push(['desktop page 200 + H1', (await page.locator('h1').count()) === 1]);
    const waHref = await page.locator('a[href^="https://wa.me/"]').first().getAttribute('href');
    results.push(['whatsapp link correct', waHref === 'https://wa.me/14374320003?text=Hi%20Findle%2C%20I%20have%20a%20question%20about%20a%20pre-construction%20home.']);
    results.push(['whatsapp visible', await page.locator('text=Chat on WhatsApp').first().isVisible()]);
    const telHref = await page.locator('a[href^="tel:"]').first().getAttribute('href');
    results.push(['tel link correct', telHref === 'tel:+14374320003']);

    await page.fill('input[name="name"]', 'Contact Browser Test');
    await page.fill('input[name="email"]', `contact-test-${Date.now()}@example.invalid`);
    await page.fill('input[name="phone"]', '4374320003');
    await page.selectOption('select[name="role"]', 'Buyer');
    await page.fill('textarea[name="message"]', 'Synthetic browser test — please ignore.');
    await page.check('input[type="checkbox"] >> nth=0'); // service consent
    await page.click('button[type="submit"]');
    await page.waitForSelector('text=MESSAGE RECEIVED', { timeout: 15000 });
    results.push(['success screen shows', true]);
    results.push(['no page errors (desktop)', errors.length === 0]);
    if (errors.length) console.log('DESKTOP ERRORS:', errors);
    await page.close();

    // --- Desktop: no-consent error state ---
    const p2 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await p2.goto('http://localhost:3100/contact', { waitUntil: 'networkidle' });
    await p2.fill('input[name="name"]', 'No Consent Browser');
    await p2.fill('input[name="email"]', 'contact-test-20261107d@example.invalid');
    await p2.fill('textarea[name="message"]', 'Should show an error, not submit.');
    await p2.click('button[type="submit"]');
    await p2.waitForSelector('p[role="alert"]', { timeout: 5000 });
    const alertText = await p2.locator('p[role="alert"]').innerText();
    results.push(['no-consent error visible', alertText.includes('confirm Sam Sharma Realty may contact you')]);
    results.push(['still on form (not success)', (await p2.locator('text=MESSAGE RECEIVED').count()) === 0]);
    await p2.close();

    // --- Mobile 390px ---
    const mob = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await mob.goto('http://localhost:3100/contact', { waitUntil: 'networkidle' });
    const overflow = await mob.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    results.push(['mobile 0px horizontal overflow', overflow === 0]);
    results.push(['mobile whatsapp visible', await mob.locator('text=Chat on WhatsApp').first().isVisible()]);
    await mob.screenshot({ path: '/tmp/contact-mobile.png', fullPage: false });
    await mob.close();
  } finally {
    await browser.close();
  }
  let fail = 0;
  for (const [name, ok] of results) { console.log((ok ? 'PASS' : 'FAIL') + ' — ' + name); if (!ok) fail++; }
  console.log(fail === 0 ? 'ALL PASS' : `${fail} FAILURES`);
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
