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
    expect(read('../app/guide/page.tsx')).toContain('condo vs a freehold home');
  });

  it('guide + FAQ use the shared short answer; every learn page uses the shared constants', () => {
    expect(read('../app/guide/page.tsx')).toContain('COOLING_OFF_SHORT_ANSWER');
    expect(read('../app/faq/page.tsx')).toContain('COOLING_OFF_SHORT_ANSWER');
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

describe('L03 — legacy finance continuity (FindleFinance STAYS, explained)', () => {
  it('/FindleFinance explains its distinct mortgage-introduction purpose and links onward to /finance', () => {
    const page = read('../app/FindleFinance/page.tsx');
    expect(page).toContain('What Findle Finance is');
    expect(page).toContain('mortgage-introduction service');
    expect(page).toContain('Nidhi Sharma');
    expect(page).toContain('#10530');
    expect(page).toContain('href="/finance"');
    expect(page).toContain('does not plan your purchase');
  });

  it('/FindleFinance is never redirected away in next.config.ts', () => {
    const cfg = read('../next.config.ts');
    expect(cfg).not.toContain("source: '/FindleFinance'");
    expect(cfg).not.toContain("destination: '/finance'");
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
  it('(a) "Market Insights" is not presented as a market-data dashboard in nav, footer or page', () => {
    expect(read('../app/components/SiteNavbar.tsx')).not.toContain(
      'Market Insights',
    );
    expect(read('../app/components/Footer.tsx')).not.toContain('Market Insights');
    const page = read('../app/marketInsights/page.tsx');
    expect(page).not.toContain('Market Insights');
    expect(page).toContain('Request a Valuation');
    expect(read('../app/components/Footer.tsx')).toContain(
      "{ label: 'Request a Valuation', href: '/marketInsights' }",
    );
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
    expect(parsed).toEqual({
      type: 'vip',
      project: 'UpTown Woodbridge',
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
    expect(privacy).toContain('Groq');
    expect(privacy).toContain('Supabase');
    expect(privacy).toContain('stay in your browser');
    expect(privacy).toContain('saved to your account');
    expect(privacy).toContain('lead records');
    expect(privacy).toContain('Nidhi Sharma');
    expect(privacy).toContain('Mortgage Alliance Company of Canada Inc.');
    expect(privacy).toContain('#10530');
    expect(privacy).toContain('never share your financial details');
    expect(privacy).toContain('connect@findle.global');
    expect(privacy).toContain('cookies only where needed to keep you signed in');
    expect(privacy).toContain('November 10, 2026');
  });

  it('privacy states the chat rules as coded: no saved chat history; chat lead capture only on in-chat agreement', () => {
    const privacy = read('../app/privacy/page.tsx');
    expect(privacy).toContain('does not save your chat history');
    expect(privacy).toContain('only if you agree in the chat to be contacted');
    // The provider email carries no project reference (intro row only);
    // the old wording that implied it did is gone.
    expect(privacy).not.toContain(
      'share your contact details and the project reference with Nidhi',
    );
    expect(privacy).toContain('mortgage service and property type');
  });

  it('privacy keeps the accurate scope lines and drops the inaccurate ones', () => {
    const privacy = read('../app/privacy/page.tsx');
    expect(privacy).not.toContain('info@findle.global');
    expect(privacy).not.toContain('We do not currently use cookies');
    expect(privacy).not.toContain('across Canada and internationally');
    expect(privacy).not.toContain('We do not use cookies');
  });
});

describe('Standing rule — zero commission / co-op wording on the site', () => {
  it('no commission/co-op wording in app/; lib/ holds only the three "never" guard comments', () => {
    const re = /commission|co-op|coop/i;
    const appHits: string[] = [];
    for (const file of walk(join(ROOT, 'app'))) {
      if (re.test(readFileSync(file, 'utf8'))) appHits.push(file);
    }
    expect(appHits).toEqual([]);
    const libHits: string[] = [];
    for (const file of walk(join(ROOT, 'lib'))) {
      const text = readFileSync(file, 'utf8');
      for (const line of text.split('\n')) {
        if (re.test(line)) libHits.push(`${file}:${line.trim()}`);
      }
    }
    expect(libHits).toHaveLength(4);
    // Each is a code comment stating the prohibition ("Never add…",
    // "never mention…", "No broker commission / co-op text") — none is
    // rendered site copy. These live in lib files outside this workstream's
    // ownership, so they are reported here, not edited here.
    for (const hit of libHits) {
      expect(hit).toMatch(/\/\//);
      expect(hit).toMatch(/never|no broker commission/i);
    }
  });
});
