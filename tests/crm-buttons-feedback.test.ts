import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Sam, Dec 17 2026 (screenshot, CRM Marketing > Templates): "Buttons
// don't work". Audit found handlers wired but feedback invisible:
// status line at page top (off-screen on mobile), Desktop/Mobile with
// no active state and near-identical width on a phone, template CTA a
// dead <span>, top nav clipped at tablet/fold widths. These lock the fix.
const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

describe('CRM button feedback (Dec 17 screenshot)', () => {
  const shared = read('app/crm/marketing/shared.tsx');
  const templates = read('app/crm/marketing/templates/page.tsx');
  const campaigns = read('app/crm/marketing/campaigns/page.tsx');
  const shell = read('app/crm/CrmShell.tsx');

  it('marketing status is a fixed toast, visible wherever tapped', () => {
    expect(shared).toContain('fixed inset-x-4 bottom-24');
    expect(shared).toContain('aria-live="polite"');
  });

  it('marketing buttons are 44px touch targets with press feedback', () => {
    expect(shared).toContain('min-h-11');
    expect(shared).toContain('touch-manipulation');
    expect(shared).toContain('active:scale-[0.97]');
  });

  it('delete/update restore the row and say so on failure', () => {
    expect(shared).toContain('Delete failed — item kept');
    expect(shared).toContain('Update failed — nothing changed');
  });

  it('Desktop/Mobile toggles show active state + real 320px mobile width', () => {
    for (const src of [templates, campaigns]) {
      expect(src).toContain('toggleCls(');
      expect(src).toContain("? 320 : '100%'");
      expect(src).toContain('Preview width:');
    }
  });

  it('template CTA is a real link, not a dead span', () => {
    expect(templates).toContain('<Link href="/directory"');
    expect(templates).not.toMatch(/<span className="mt-4 inline-block rounded-full/);
  });

  it('Preview scrolls into view; Save/Delete show busy + confirm', () => {
    expect(templates).toContain('scrollIntoView');
    expect(templates).toContain('window.confirm');
    expect(templates).toContain("busy === 'save'");
  });

  it('"Use in a campaign" carries the template copy into Campaigns', () => {
    expect(templates).toContain('findle-crm-template-draft');
    expect(campaigns).toContain('findle-crm-template-draft');
    expect(campaigns).toContain('Template loaded:');
  });

  it('tablet/fold widths get bottom bar + More, not clipped top nav', () => {
    expect(shell).toContain('hidden lg:flex');
    expect(shell).toContain('lg:hidden fixed bottom-0');
    expect(shell).not.toContain('hidden md:flex');
  });
});
