// tests/rectification-content.test.ts — Rectification round (Nov 10, 2026):
// routes + content + trust (L01, L03, L04, C01, C02; T22, T26 support).
//
// Verifies the re-audit findings against the LOCAL tree with evidence, not
// from a build or an HTTP 200. Every check names the exact file it reads.
// Counsel review of the cooling-off wording is still PENDING — these tests
// pin the verified facts (HCRA + O. Reg. 290/26), not legal sign-off.

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  COOLING_OFF_CONDO,
  COOLING_OFF_FREEHOLD_TODAY,
  COOLING_OFF_FREEHOLD_FROM_2028,
  COOLING_OFF_SHORT_ANSWER,
} from '../lib/cooling-off';
import { vipTalkUrl, parseEnquiryIntent } from '../lib/enquiry-intent';

const read = (rel: string) =>
  readFileSync(new URL(rel, import.meta.url), 'utf8');

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) {
      if (entry === 'node_modules' || entry === '.next') continue;
      walk(p, out);
    } else if (/\.(ts|tsx)$/.test(entry)) {
      out.push(p);
    }
  }
  return out;
}

const ROOT = new URL('..', import.meta.url).pathname;

describe('C01 — cooling-off single source of truth (lib/cooling-off.ts)', () => {
  it('short answer splits condo from freehold and dates the freehold start to January 1, 2028', () => {
    expect(COOLING_OFF_SHORT_ANSWER).toContain(COOLING_OFF_CONDO);
    expect(COOLING_OFF_SHORT_ANSWER).toContain(COOLING_OFF_FREEHOLD_TODAY);
    expect(COOLING_OFF_SHORT_ANSWER).toContain('January 1, 2028');
    expect(COOLING_OFF_SHORT_ANSWER).toContain('Condominium Act, 1998, s. 73');
    expect(COOLING_OFF_SHORT_ANSWER).toContain('O. Reg. 290/26');
  });

  it('no generic 10-day claim without the property-type split; no stale January 1, 2027', () => {
    const owned = [
      '../lib/cooling-off.ts',
      '../app/guide/page.tsx',
      '../app/faq/page.tsx',
      '../app/learn/pre-construction-buying-process-ontario/page.tsx',
      '../app/learn/freehold-vs-condo-townhouse/page.tsx',
      '../app/learn/pre-construction-deposit-schedules/page.tsx',
      '../app/learn/interim-occupancy-vs-final-closing/page.tsx',
      '../app/learn/builder-due-diligence/page.tsx',
    ];
    for (const rel of owned) {
      const text = read(rel);
      if (rel === '../app/guide/page.tsx') {
        // The guide's single January 1, 2027 mention is the Tarion
        // freehold-registration coverage-consequence deferral, not
        // cooling-off (its cooling-off copy says January 1, 2028).
        expect(text.match(/January 1, 2027/g), rel).toHaveLength(1);
        expect(text, rel).toContain(
          'Tarion defers the coverage consequences to January 1, 2027',
        );
        continue;
      }
      expect(text, rel).not.toContain('January 1, 2027');
    }
    // The only "10-day" question titles left are property-specific.
    expect(read('../app/faq/page.tsx')).not.toContain(
      'What is the 10-day cooling-off period?',
    );
    expect(read('../app/guide/page.tsx')).not.toContain(
      'What is the cooling-off period?',
    );
    expect(read('../app/faq/page.tsx')).toContain('condo vs a freehold home');
    // Guide heading asks the same split in its own words.
    expect(read('../app/guide/page.tsx')).toContain(
      'does it apply to freehold homes?',
    );
  });

  it('guide + FAQ carry the split (condensed copy from lib/cooling-off.ts); every learn page uses the shared constants', () => {
    // Phase C condensed guide/FAQ copy is written from lib/cooling-off.ts
    // (header comments in both files); the shared-constant import is
    // intentionally gone there, so pin the substantive split instead.
    for (const rel of ['../app/guide/page.tsx', '../app/faq/page.tsx']) {
      const text = read(rel);
      expect(text, rel).toContain('no statutory cooling-off period today');
      expect(text, rel).toContain('January 1, 2028');
      expect(text, rel).toContain('O. Reg. 290/26');
    }
    expect(read('../app/faq/page.tsx')).toContain(
      'Condominium Act, 1998, s. 73',
    );
    for (const rel of [
      '../app/learn/pre-construction-buying-process-ontario/page.tsx',
      '../app/learn/freehold-vs-condo-townhouse/page.tsx',
      '../app/learn/pre-construction-deposit-schedules/page.tsx',
      '../app/learn/interim-occupancy-vs-final-closing/page.tsx',
      '../app/learn/builder-due-diligence/page.tsx',
    ]) {
      expect(read(rel), rel).toContain('COOLING_OFF_FREEHOLD_FROM_2028');
      expect(read(rel), rel).toContain('COOLING_OFF_CONDO');
    }
    // Counsel review of the final wording is still PENDING — the source
    // file says so; this test pins that the claim is never made.
    expect(read('../lib/cooling-off.ts')).toMatch(/counsel review/i);
    expect(read('../lib/cooling-off.ts')).toMatch(/needs counsel review/i);
  });
});

describe('L01 — Tridel developer link + permanent redirect', () => {
  it('next.config.ts keeps exactly one permanent redirect from the old slug', () => {
    const cfg = read('../next.config.ts');
    const sources = cfg.match(/source: '\/developers\/tridel-homes'/g) ?? [];
    expect(sources).toHaveLength(1);
    expect(cfg).toContain("source: '/developers/tridel-homes'");
    expect(cfg).toContain("destination: '/developers/tridel'");
    expect(cfg).toContain('permanent: true');
  });

  it('no source link in app/ or lib/ still points at /developers/tridel-homes', () => {
    for (const dir of ['app', 'lib']) {
      for (const file of walk(join(ROOT, dir))) {
        if (file.endsWith('next.config.ts')) continue;
        expect(readFileSync(file, 'utf8'), file).not.toContain(
          '/developers/tridel-homes',
        );
      }
    }
  });

  it('the project-page developer map points Tridel at /developers/tridel', () => {
    expect(read('../app/projects/[slug]/page.tsx')).toContain(
      "['tridel', '/developers/tridel']",
    );
  });
});

describe('L03 — legacy finance continuity (/FindleFinance 301s to /finance/mortgages)', () => {
  // Retired Nov 30, 2026 (Phase B mixed-case renames): the standalone
  // /FindleFinance page is gone and the route intentionally 301-redirects
  // (both case variants, one hop) to the mortgage-introduction page.
  it('/FindleFinance and /findlefinance 301 to /finance/mortgages in next.config.ts', () => {
    const cfg = read('../next.config.ts');
    expect(cfg).toContain(
      "{ source: '/FindleFinance', destination: '/finance/mortgages', statusCode: 301 }",
    );
    expect(cfg).toContain(
      "{ source: '/findlefinance', destination: '/finance/mortgages', statusCode: 301 }",
    );
  });

  it('the redirect target is the introduction-only mortgage page with licence disclosure', () => {
    const page = read('../app/finance/mortgages/page.tsx');
    expect(page).toContain('introduction service only');
    expect(page).toContain('Nidhi Sharma');
    expect(page).toContain('Mortgage Alliance Company of Canada Inc.');
    expect(page).toContain('#10530');
    expect(page).toContain('No financial details');
  });

  it('My Move closing-costs link carries the finance-hub context (href /finance, not /FindleFinance)', () => {
    const myMove = read('../app/my-move/page.tsx');
    expect(myMove).toContain(
      "label: 'Review closing costs in the finance hub', href: '/finance'",
    );
    expect(myMove).not.toContain("href: '/FindleFinance'");
  });
});

describe('L04 — labels, VIP intent, three steps', () => {
  it('(a) "Market Insights" is retired: nav/footer carry Home Report, /marketInsights 301s to /home-evaluation', () => {
    // Retired: app/marketInsights/ is gone; Dec 19, 2026 /home-evaluation
    // (Home Report) is the one canonical sell/valuation page.
    expect(read('../app/components/SiteNavbar.tsx')).not.toContain(
      'Market Insights',
    );
    expect(read('../app/components/Footer.tsx')).not.toContain('Market Insights');
    expect(read('../app/components/Footer.tsx')).toContain(
      "{ label: 'Home Report', href: '/home-evaluation' }",
    );
    const cfg = read('../next.config.ts');
    expect(cfg).toContain(
      "{ source: '/marketInsights', destination: '/home-evaluation', statusCode: 301 }",
    );
    const page = read('../app/home-evaluation/page.tsx');
    expect(page).not.toContain('Market Insights');
    expect(page).toContain('Home Report — What Could Your Home Sell For?');
    // Honest label: asking-price range, not market value / appraisal.
    expect(page).toContain('Not an appraisal or market value');
  });

  it('(b) header VIP action carries VIP intent in the URL, with project/model context round-tripping', () => {
    expect(vipTalkUrl()).toBe('/talk-to-sam?type=vip');
    const url = vipTalkUrl({
      projectTitle: 'UpTown Woodbridge',
      model: 'Towns',
    });
    expect(url).toBe(
      '/talk-to-sam?type=vip&project=UpTown+Woodbridge&model=Towns',
    );
    const parsed = parseEnquiryIntent(new URL(url, 'http://localhost').search);
    // Dec 3, 2026: slug + city joined the intent (duplicate-title
    // disambiguation); absent fields parse back as null.
    expect(parsed).toEqual({
      type: 'vip',
      project: 'UpTown Woodbridge',
      projectSlug: null,
      city: null,
      model: 'Towns',
    });
    const withSlugCity = parseEnquiryIntent(
      new URL(
        vipTalkUrl({
          projectTitle: 'UpTown Woodbridge',
          projectSlug: 'uptown-woodbridge',
          city: 'Vaughan',
          model: 'Towns',
        }),
        'http://localhost',
      ).search,
    );
    expect(withSlugCity).toEqual({
      type: 'vip',
      project: 'UpTown Woodbridge',
      projectSlug: 'uptown-woodbridge',
      city: 'Vaughan',
      model: 'Towns',
    });
    // No sensitive data ever travels in the URL.
    expect(url).not.toMatch(/email|phone|budget|password/i);
    expect(read('../app/components/SiteNavbar.tsx')).toContain('vipTalkUrl()');
    expect(read('../app/talk-to-sam/page.tsx')).toContain(
      "q.get('project')",
    );
  });

  it('(c) the purchase wizard says three steps everywhere — zero "Four steps" matches repo-wide', () => {
    const hits: string[] = [];
    for (const dir of ['app', 'lib']) {
      for (const file of walk(join(ROOT, dir))) {
        if (/four steps/i.test(readFileSync(file, 'utf8'))) hits.push(file);
      }
    }
    expect(hits).toEqual([]);
  });
});

describe('C02 — privacy scope matches actual processing (alignment, not a leak)', () => {
  it('privacy names AI processing, local drafts, account saving, lead records and the mortgage handoff', () => {
    const privacy = read('../app/privacy/page.tsx');
    // Dec 20, 2026 privacy version (Phase 5, live).
    expect(privacy).toContain('Groq');
    expect(privacy).toContain('Supabase');
    expect(privacy).toContain(
      'in your browser as a guest; in your account when signed in',
    );
    expect(privacy).toContain('Consent records');
    expect(privacy).toContain('one-click unsubscribe');
    expect(privacy).toContain('Nidhi Sharma');
    expect(privacy).toContain('Mortgage Alliance Company of Canada Inc.');
    expect(privacy).toContain('#10530');
    expect(privacy).toContain('Never your financial details');
    expect(privacy).toContain('connect@findle.global');
    expect(privacy).toContain('essential cookies keep you signed in');
    expect(privacy).toContain(
      'Google Analytics loads only if you click Accept',
    );
    expect(privacy).toContain('Last Updated: December 20, 2026');
  });

  it('privacy states the chat rules as coded: no saved chat history; chat lead capture only on in-chat agreement', () => {
    const privacy = read('../app/privacy/page.tsx');
    expect(privacy).toContain('We do not save chat history on our servers');
    expect(privacy).toContain(
      'stored as a lead only if you agree in chat to be contacted',
    );
    // The handoff is contact details + service/property type only.
    expect(privacy).not.toContain(
      'share your contact details and the project reference with Nidhi',
    );
    expect(privacy).toContain('contact details + service/property type');
  });

  it('privacy keeps the accurate scope lines and drops the inaccurate ones', () => {
    const privacy = read('../app/privacy/page.tsx');
    expect(privacy).not.toContain('info@findle.global');
    expect(privacy).not.toContain('We do not currently use cookies');
    expect(privacy).not.toContain('across Canada and internationally');
    expect(privacy).not.toContain('We do not use cookies');
  });
});

describe('Standing rule — zero commission / co-op wording on public Findle', () => {
  // Scope (Dec 21, 2026): the rule bars broker commission / co-op wording
  // on PUBLIC surfaces. Since this test was written, private commission
  // trackers shipped behind login (CRM, admin money, mortgage CRM), so
  // those trees are excluded by path — every other app/ file must carry
  // no rendered commission/co-op wording at all (guard comments and the
  // "Privacy Commissioner" false positive aside). lib/ likewise: private
  // CRM/mortgage modules and Sam's book text are excluded by name; every
  // remaining hit must be a prohibition/guard or the co-op property type.
  const PRIVATE_APP_PREFIXES = [
    'app/admin/', // admin money tracker (login-gated)
    'app/crm/', // team CRM incl. private commission tracker
    'app/api/', // CRM/mortgage API routes (private, actor-scoped)
    'app/mortgage/', // mortgage CRM workspace (role-gated in layout)
  ];
  const PRIVATE_LIB = [
    /^crm-/, // CRM engines/templates (private)
    /^mortgage-/, // mortgage CRM + its commission computation (private)
    // Sam's authored book (Are You For Real?) discusses commissions
    // generically as seller education — not broker co-op on a listing.
    // Flagged to Sam Dec 21, 2026; not silently blessed here.
    /^book-content\.ts$/,
  ];
  const re = /commission|co-op|coop/i;
  const rel = (file: string) => file.slice(ROOT.length);

  it('no rendered commission/co-op wording in public app/ surfaces', () => {
    const offenders: string[] = [];
    for (const file of walk(join(ROOT, 'app'))) {
      const r = rel(file);
      if (PRIVATE_APP_PREFIXES.some((prefix) => r.startsWith(prefix))) continue;
      for (const line of readFileSync(file, 'utf8').split('\n')) {
        if (!re.test(line)) continue;
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('*')) continue;
        if (/Privacy Commissioner/.test(line)) continue;
        offenders.push(`${r}:${trimmed}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('lib/ outside private CRM/mortgage/book holds only prohibitions, guards and the co-op property type', () => {
    const offenders: string[] = [];
    for (const file of walk(join(ROOT, 'lib'))) {
      const r = rel(file);
      const base = r.split('/').pop() ?? r;
      if (PRIVATE_LIB.some((pattern) => pattern.test(base))) continue;
      for (const line of readFileSync(file, 'utf8').split('\n')) {
        if (!re.test(line)) continue;
        const trimmed = line.trim();
        // Guard comments stating the prohibition.
        if (trimmed.startsWith('//') || trimmed.startsWith('*')) continue;
        // Prohibition strings / guard checks (prompt rules, publish guards).
        if (/never|no (broker )?commission|no commission|must never publish/i.test(line)) continue;
        // Banned-terms regex guard (agent prompt library blocklist).
        if (/\/commission\/i/.test(line)) continue;
        // Co-op as a property type (classification / MLS filter), not co-op pay.
        if (/co-op/i.test(line) && !/commission/i.test(line)) continue;
        offenders.push(`${r}:${trimmed}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
