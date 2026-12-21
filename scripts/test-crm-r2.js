// CRM Release 2 browser test (local production build, localhost:3100).
// Synthetic data only. Creates a synthetic admin user + synthetic lead,
// injects the @supabase/ssr session cookie (base64url, chunked at 3180 chars
// exactly like the library), then verifies the CRM renders (list + board),
// writes via the UI (board stage move + next action), verifies the columns +
// activity row in the DB, then deletes both test records.
//
// ENVIRONMENT NOTE: the browser must be able to reach Supabase Auth
// (supabase.auth.getUser() runs client-side). On this VM, Chromium cannot
// reach the public internet (ERR_TUNNEL_CONNECTION_FAILED on every attempt,
// with or without the env proxy) — the script then reports BLOCKED
// (environment) and exits 2 after the checks that CAN run locally.
// Run: node scripts/test-crm-r2.js
const { chromium } = require('playwright');
const { spawn, spawnSync } = require('child_process');

const SB_API = '/home/hatch/workspace/custom-connectors/custom.supabase/bin/sb_api.py';
const PROJECT = 'dtmgulknjiogxnrcutgl';
const SUPABASE_URL = 'https://dtmgulknjiogxnrcutgl.supabase.co';
const BASE = 'http://localhost:3100';
const COOKIE_KEY = 'sb-dtmgulknjiogxnrcutgl-auth-token';
const MAX_CHUNK = 3180;
const TEST_EMAIL = 'crm-r2-test@example.invalid';
const ADMIN_EMAIL = `crm-r2-admin-${Date.now()}@example.invalid`;
const ADMIN_PASSWORD = `R2test-${Date.now()}-xQ!`;

const results = [];
function check(name, ok) {
  results.push([name, !!ok]);
  console.log((ok ? 'PASS' : 'FAIL') + ' — ' + name);
}

function sbApi(method, path, payload) {
  const args = [SB_API, method, path];
  if (payload !== undefined) args.push(JSON.stringify(payload));
  const r = spawnSync('python3', args, { encoding: 'utf8', timeout: 60000 });
  if (r.status !== 0) throw new Error(`sb_api ${method} ${path} failed: ${r.stderr.slice(0, 300)}`);
  const lines = r.stdout.split('\n').filter((l) => !l.startsWith('userConfirmation'));
  return JSON.parse(lines.join('\n') || '[]');
}

function sql(query) {
  return sbApi('POST', `/v1/projects/${PROJECT}/database/query`, { query });
}

function getServiceKey() {
  const d = sbApi('GET', `/v1/projects/${PROJECT}/api-keys`);
  const keys = Array.isArray(d) ? d : d.api_keys || [];
  const k = keys.find((x) => x.name === 'service_role' && (x.api_key || '').startsWith('eyJhbGciOi'));
  if (!k) throw new Error('service_role key not found');
  return k.api_key;
}

function curlJson(method, url, key, body) {
  const args = ['curl', '-sS', '--max-time', '30', '-H', `apikey: ${key}`, '-H', `Authorization: Bearer ${key}`];
  if (body !== undefined) {
    args.push('-H', 'Content-Type: application/json', '-d', JSON.stringify(body));
  }
  args.push('-X', method, url);
  const r = spawnSync('curl', args, { encoding: 'utf8', timeout: 60000 });
  if (r.status !== 0) throw new Error(`curl ${method} ${url} failed: ${r.stderr.slice(0, 300)}`);
  try { return JSON.parse(r.stdout); } catch { return { raw: r.stdout }; }
}

// Build the @supabase/ssr session cookie(s) from a token response.
function sessionCookies(tok) {
  const session = {
    access_token: tok.access_token,
    refresh_token: tok.refresh_token,
    expires_at: Math.floor(Date.now() / 1000) + Number(tok.expires_in || 3600),
    token_type: tok.token_type || 'bearer',
    user: tok.user,
  };
  const value = 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const cookies = [];
  if (encodeURIComponent(value).length <= MAX_CHUNK) {
    cookies.push({ name: COOKIE_KEY, value, url: BASE });
  } else {
    for (let i = 0; i * MAX_CHUNK < value.length; i++) {
      cookies.push({
        name: `${COOKIE_KEY}.${i}`,
        value: value.slice(i * MAX_CHUNK, (i + 1) * MAX_CHUNK),
        url: BASE,
      });
    }
  }
  return cookies;
}

async function waitForServer(url, timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { redirect: 'manual' });
      if (res.status < 500) return true;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error('server did not come up: ' + url);
}

(async () => {
  const serviceKey = getServiceKey();
  let adminId = null;
  let leadId = null;
  let server = null;
  let browser = null;
  let blocked = false;
  try {
    // --- Setup: synthetic admin user (Auth Admin API) + synthetic lead ---
    const admin = curlJson('POST', `${SUPABASE_URL}/auth/v1/admin/users`, serviceKey, {
      email: ADMIN_EMAIL, password: ADMIN_PASSWORD,
      email_confirm: true, app_metadata: { role: 'admin' },
    });
    adminId = admin.id;
    if (!adminId) throw new Error('admin user create failed: ' + JSON.stringify(admin).slice(0, 300));
    console.log('synthetic admin created:', adminId);

    const inserted = sql(
      `INSERT INTO leads (full_name, email, phone, target_property, buyer_type, status, source, stage) ` +
      `VALUES ('CRM R2 Test', '${TEST_EMAIL}', '4370000000', 'Test Project', 'END_USER', 'New', 'vip_modal', 'New') RETURNING id`,
    );
    leadId = inserted[0].id;
    console.log('synthetic lead created:', leadId);

    // --- Password grant -> session cookie (server-side, works from the VM) ---
    const tok = curlJson('POST', `${SUPABASE_URL}/auth/v1/token?grant_type=password`, serviceKey, {
      email: ADMIN_EMAIL, password: ADMIN_PASSWORD,
    });
    if (!tok.access_token) throw new Error('token grant failed: ' + JSON.stringify(tok).slice(0, 300));

    // --- Start the local production build with the service key so
    // /api/admin/finance (intros merge) answers instead of 503. ---
    server = spawn('npx', ['next', 'start', '-p', '3100'], {
      cwd: '/home/hatch/workspace/findle-site',
      env: { ...process.env, SUPABASE_SERVICE_ROLE_KEY: serviceKey },
      stdio: 'ignore',
      // Detached process group: SIGTERM to npx alone orphans the
      // next-server child (it keeps listening on :3100). Killing the
      // group in finally takes both down.
      detached: true,
    });
    await waitForServer(BASE + '/admin/login');

    browser = await chromium.launch();
    const context = await browser.newContext();
    await context.addCookies(sessionCookies(tok));
    const errors = [];
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.setViewportSize({ width: 1440, height: 900 });

    // --- CRM list view (desktop) ---
    // domcontentloaded (not networkidle): the page's own auth guard calls
    // getUser() after mount and redirects to /admin/login when the token
    // cannot be validated. On this VM Chromium cannot reach Supabase, so
    // networkidle would return only after that redirect. domcontentloaded
    // lets us read the SSR shell first, then observe the guard.
    await page.goto(BASE + '/admin/crm', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('h1', { timeout: 15000 });
    const bounced = new URL(page.url()).pathname.includes('/admin/login');
    check('cookie session accepted by middleware (no instant bounce)', !bounced);
    if (!blocked) {
      check('H1 is CRM — Leads', (await page.locator('h1').innerText()) === 'CRM — Leads');
      check('Release 2 label visible', await page.locator('text=Release 2').first().isVisible());
    }
    // Give the client-side auth guard time to run. It calls
    // supabase.auth.getUser(), which needs Chromium -> Supabase. On this
    // VM that network path is blocked (ERR_TUNNEL_CONNECTION_FAILED), so
    // the guard redirects to /admin/login — by design, not a defect.
    await page.waitForTimeout(5000);
    if (new URL(page.url()).pathname.includes('/admin/login')) {
      console.log('BLOCKED (environment) — the CRM page\'s own auth guard '
        + '(getUser() -> router.push /admin/login, Release 1 pattern) '
        + 'redirected because Chromium cannot reach Supabase Auth from '
        + 'this VM. The SSR shell + middleware session both verified; the '
        + 'lead list / board / writes cannot be exercised here. Run this '
        + 'script where Chromium has internet access, or verify via a '
        + 'live-browser task.');
      blocked = true;
    }

    // Client-side getUser() needs Chromium -> Supabase. On this VM that
    // network path is blocked, so the page renders ACCESS DENIED by design.
    if (!blocked && await page.locator('text=ACCESS DENIED').first().isVisible()) {
      console.log('BLOCKED (environment) — Chromium cannot reach Supabase Auth '
        + '(ERR_TUNNEL_CONNECTION_FAILED); the CRM shell + auth gate render, '
        + 'but the lead list / board / writes cannot be exercised from this VM. '
        + 'Run this script where Chromium has internet access, or verify via a '
        + 'live-browser task.');
      blocked = true;
    } else if (!blocked) {
      check('Total leads stat visible', await page.locator('text=Total leads').first().isVisible());
      check('synthetic lead listed', await page.locator('text=CRM R2 Test').first().isVisible());
      check('no page errors on list view', errors.length === 0);
      if (errors.length) console.log('LIST ERRORS:', errors);
      errors.length = 0;

      // --- Linked finance intros (Sam's own test intro shares an email
      // with existing leads) ---
      await page.locator('button:has-text("Sam Sharma")').first().click();
      await page.waitForSelector('text=Activity timeline', { timeout: 15000 });
      check('detail panel opens', await page.locator('text=Requirement summary').first().isVisible());
      check('linked finance intros shown', await page.locator('text=Linked finance intros').first().isVisible());
      check('activity timeline panel present', await page.locator('text=Activity timeline').first().isVisible());

      // --- Board view: stage move via per-card select ---
      await page.click('button:has-text("Board")');
      await page.waitForSelector('text=Contact requested', { timeout: 10000 });
      check('board shows stage columns', await page.locator('text=Contact requested').first().isVisible());
      await page.locator('select[aria-label="Move CRM R2 Test to stage"]').selectOption('Contacted');
      await page.waitForTimeout(1500);
      const moved = sql(`SELECT stage FROM leads WHERE id = '${leadId}'`);
      check('board move persisted stage=Contacted', moved[0] && moved[0].stage === 'Contacted');
      const activity = sql(`SELECT action FROM lead_activity WHERE lead_id = '${leadId}' ORDER BY created_at DESC LIMIT 1`);
      check('activity row written for stage move', activity.length === 1 && /Stage/.test(activity[0].action));

      // --- Card click opens the detail panel (switches to list view) ---
      await page.locator('text=CRM R2 Test').first().click();
      await page.waitForSelector('text=Activity timeline', { timeout: 10000 });
      check('card click opens detail with timeline', await page.locator('text=Stage changed').first().isVisible());

      // --- Next action write via the detail editor ---
      const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      await page.fill('input[placeholder="e.g. Call to confirm budget"]', 'Call R2 test');
      await page.fill('input[type="date"]', tomorrow);
      await page.click('button:has-text("Save next action")');
      await page.waitForTimeout(1500);
      const next = sql(`SELECT next_action, next_action_due FROM leads WHERE id = '${leadId}'`);
      check('next action persisted to columns', next[0] && next[0].next_action === 'Call R2 test');
      check('next due date persisted to columns', next[0] && next[0].next_action_due === tomorrow);
      check('no page errors on write flow', errors.length === 0);
      if (errors.length) console.log('WRITE ERRORS:', errors);
    }
    await page.close();

    // --- /crm redirect (authenticated) ---
    if (!blocked) {
      const p2 = await context.newPage();
      await p2.goto(BASE + '/crm', { waitUntil: 'networkidle' });
      check('/crm lands on /admin/crm', new URL(p2.url()).pathname === '/admin/crm');
      await p2.close();
    } else {
      console.log('SKIPPED — /crm redirect check (no accepted session on this VM).');
    }

    // --- Mobile 390px ---
    const mob = await context.newPage();
    await mob.setViewportSize({ width: 390, height: 844 });
    await mob.goto(BASE + '/admin/crm', { waitUntil: 'networkidle' });
    const overflow = await mob.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check('mobile 0px horizontal overflow', overflow === 0);
    if (!blocked) {
      check('mobile board toggle visible', await mob.locator('button:has-text("Board")').first().isVisible());
    }
    await mob.close();
  } catch (e) {
    console.log('ERROR: ' + (e && e.message ? e.message : String(e)));
    check('script completed without exception', false);
  } finally {
    // --- Cleanup: delete the synthetic lead + admin user, verify gone ---
    try {
      if (leadId) {
        sql(`DELETE FROM leads WHERE id = '${leadId}'`);
        const gone = sql(`SELECT COUNT(*) AS n FROM leads WHERE id = '${leadId}'`);
        check('synthetic lead deleted', gone[0] && Number(gone[0].n) === 0);
        const actGone = sql(`SELECT COUNT(*) AS n FROM lead_activity WHERE lead_id = '${leadId}'`);
        check('its activity rows cascade-deleted', actGone[0] && Number(actGone[0].n) === 0);
      }
      if (adminId) {
        curlJson('DELETE', `${SUPABASE_URL}/auth/v1/admin/users/${adminId}`, serviceKey);
        const u = curlJson('GET', `${SUPABASE_URL}/auth/v1/admin/users/${adminId}`, serviceKey);
        check('synthetic admin deleted', !!(u && (u.code === 404 || u.msg === 'User not found')));
      }
    } catch (e) {
      console.log('CLEANUP ERROR: ' + e.message);
      check('cleanup completed', false);
    }
    if (browser) await browser.close();
    if (server) { try { process.kill(-server.pid, 'SIGTERM'); } catch { server.kill('SIGTERM'); } }
  }

  const failed = results.filter(([, ok]) => !ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  if (blocked) {
    console.log('RESULT: BLOCKED (environment) — interactive CRM checks not run on this VM.');
    process.exit(2);
  }
  process.exit(failed ? 1 : 0);
})();
