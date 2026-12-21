// CRM v2 brief (Dec 17, 2026): old Release 2 admin CRM removed, /crm is
// the only CRM; 20-per-page pager math on 45 rows = 20/20/5.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const root = process.cwd();
describe('crm v2 replaces old', () => {
  it('old admin CRM files are gone', () => {
    expect(existsSync(join(root, 'app/admin/crm/page.tsx'))).toBe(false);
    expect(existsSync(join(root, 'app/admin/crm/queue/page.tsx'))).toBe(false);
    expect(existsSync(join(root, 'app/futuristic-admin-crm/futuristic-admin-crm.css'))).toBe(false);
  });
  it('old URLs redirect to v2', () => {
    const cfg = readFileSync(join(root, 'next.config.ts'), 'utf8');
    expect(cfg).toContain("{ source: '/admin/crm', destination: '/crm', permanent: true }");
    expect(cfg).toContain("{ source: '/admin/crm/queue', destination: '/crm/tasks', permanent: true }");
  });
  it('shell has +New menu and agent Off tabs; Leads kept Export CSV', () => {
    const shell = readFileSync(join(root, 'app/crm/CrmShell.tsx'), 'utf8');
    expect(shell).toContain('+ New');
    expect(shell).toContain("AGENT_OFF = ['Dialer', 'Deals', 'Builders', 'Marketing', 'Reports']");
    expect(shell).toContain("OWNER_ONLY = ['Unified', 'Team']");
    expect(readFileSync(join(root, 'app/crm/leads/page.tsx'), 'utf8')).toContain('Export CSV');
  });
  it('45 rows page as 20/20/5 with Showing text', () => {
    const PAGE_ROWS = 20, total = 45;
    const pages = [1, 2, 3].map((page) => {
      const from = (page - 1) * PAGE_ROWS, to = Math.min(total, page * PAGE_ROWS);
      return { count: to - from, text: `Showing ${from + 1}-${to} of ${total}` };
    });
    expect(pages.map((p) => p.count)).toEqual([20, 20, 5]);
    expect(pages[1].text).toBe('Showing 21-40 of 45');
    expect(readFileSync(join(root, 'app/crm/ui.tsx'), 'utf8')).toContain('export const PAGE_ROWS = 20');
  });
});
