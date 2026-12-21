// CRM links/buttons audit regressions (Dec 3 2026): Sam reported CRM
// links/buttons "does not function" on live. These pin the root causes
// found by the mocked click audit so they cannot silently return.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const crmFiles = [
  'app/crm/CrmShell.tsx', 'app/crm/ui.tsx', 'app/crm/page.tsx',
  'app/crm/pipeline/page.tsx', 'app/crm/leads/page.tsx',
  'app/crm/leads/[id]/page.tsx', 'app/crm/tasks/page.tsx',
  'app/crm/dialer/page.tsx', 'app/crm/inbox/page.tsx',
  'app/crm/automations/page.tsx', 'app/crm/deals/page.tsx',
  'app/crm/builders/page.tsx', 'app/crm/growth/page.tsx',
  'app/crm/reports/page.tsx', 'app/crm/settings/page.tsx',
  'app/crm/ChannelStatus.tsx', 'app/crm/VideoDraft.tsx',
];

describe('crm links audit regressions', () => {
  it('no dead placeholder hrefs or no-op handlers in CRM screens', () => {
    for (const f of crmFiles) {
      const s = read(f);
      expect(s, f).not.toContain('href="#"');
      expect(s, f).not.toContain('onClick={() => {}}');
      expect(s, f).not.toContain('href=""');
    }
  });

  it('desktop nav scrolls instead of clipping links at laptop widths', () => {
    const s = read('app/crm/CrmShell.tsx');
    expect(s).toContain('overflow-x-auto');
    expect(s).toContain('aria-current');
    expect(s).toContain('scrollIntoView'); // mobile active tab
  });

  it('cookie notice never overlays CRM/admin chrome', () => {
    const s = read('app/components/SiteTracker.tsx');
    expect(s).toContain("pathname.startsWith('/crm')");
  });

  it('KPI cards can be links/buttons with a visible arrow affordance', () => {
    const s = read('app/crm/ui.tsx');
    expect(s).toContain('href?: string');
    expect(s).toContain('→');
    expect(read('app/crm/page.tsx')).toContain("href=\"/crm/leads\""); // Style 1 All leads link
    expect(read('app/crm/deals/page.tsx')).toContain('onClick={() => setStatusFilter');
  });

  it('builders health View more is not wired to commissions', () => {
    const s = read('app/crm/builders/page.tsx');
    const occurrences = s.match(/state=\{commissionsView\}/g) || [];
    expect(occurrences).toHaveLength(1);
    expect(s).toContain('state={healthView}');
  });

  it('deals View more total follows the deal search filter', () => {
    const s = read('app/crm/deals/page.tsx');
    expect(s).toContain('total={filteredDeals.length}');
  });

  it('detailed action messages are not overwritten by generic ok text', () => {
    for (const f of ['app/crm/deals/page.tsx', 'app/crm/builders/page.tsx']) {
      expect(read(f), f).toContain("typeof r === 'string'");
    }
  });

  it('pipeline board cards offer a touch stage menu (drag is desktop-only)', () => {
    const s = read('app/crm/pipeline/page.tsx');
    expect(s).toContain('to stage`');
    expect(s).toContain('onMove={move}');
  });

  it('lead Book visit prefills the linked lead on Tasks', () => {
    expect(read('app/crm/leads/[id]/page.tsx')).toContain('/crm/tasks?contact=${c.id}');
    expect(read('app/crm/tasks/page.tsx')).toContain("get('contact')");
  });

  it('inbox empty draft and dialer queue explain themselves', () => {
    expect(read('app/crm/inbox/page.tsx')).toContain('the box is empty');
    expect(read('app/crm/dialer/page.tsx')).toContain('Restart queue');
    expect(read('app/crm/inbox/page.tsx')).toContain('key={active.contactId}');
  });

  it('automation toggles surface write errors instead of fake Saved', () => {
    const s = read('app/crm/automations/page.tsx');
    expect(s).toContain('Could not save switch');
    expect(s).toContain('dry-run locked');
  });

  it('settings reset persists and reports feedback', () => {
    const s = read('app/crm/settings/page.tsx');
    expect(s).toContain('Reset to brief defaults');
    expect(s).toContain('scoring_save'); // server-side save + feedback, not per-browser
  });
});
