// tests/nav-menu.test.ts — role-filtered account menu (navigation
// scenario plan, 2026-11-28, §2.2). The menu is UX only, but the filter
// must be exact: a client must never be OFFERED an internal tool, and a
// broker must never see another role's surfaces.
import { describe, it, expect } from 'vitest';
import { buildAccountMenuItems } from '../lib/nav-menu';
import type { NavRoles } from '../lib/nav-roles';

const base: NavRoles = {
  email: 'someone@example.com',
  isAdmin: false,
  isBroker: false,
  agentStatus: null,
  mortgageView: 'none',
};

function hrefs(roles: NavRoles): string[] {
  return buildAccountMenuItems(roles).map((i) => i.href);
}

function labels(roles: NavRoles): string[] {
  return buildAccountMenuItems(roles).map((i) => i.label);
}

describe('buildAccountMenuItems', () => {
  it('client: My Findle, Saved homes, Finance, Become an agent — no workspace/admin items', () => {
    const items = buildAccountMenuItems(base);
    expect(hrefs(base)).toEqual(['/', '/my', '/finance', '/agents/signup']);
    expect(labels(base)).toContain('Become an agent');
    expect(JSON.stringify(items)).not.toContain('/mortgage');
    expect(JSON.stringify(items)).not.toContain('/admin');
    expect(JSON.stringify(items)).not.toContain('/agents/workspace');
  });

  it('pending agent: workspace (pending) + application status, no Mortgage CRM / Admin', () => {
    const roles: NavRoles = { ...base, agentStatus: 'pending' };
    expect(hrefs(roles)).toEqual(['/', '/my', '/finance', '/agents/workspace', '/agents/signup']);
    expect(labels(roles)).toContain('Agent workspace — pending');
    expect(labels(roles)).toContain('Application pending');
    expect(JSON.stringify(buildAccountMenuItems(roles))).not.toContain('/mortgage');
    expect(JSON.stringify(buildAccountMenuItems(roles))).not.toContain('/admin/crm');
  });

  it('approved agent: workspace + Refer to Nidhi (public /finance, never a CRM link)', () => {
    const roles: NavRoles = { ...base, agentStatus: 'active' };
    expect(hrefs(roles)).toEqual(['/', '/my', '/finance', '/agents/workspace', '/finance']);
    expect(labels(roles)).toContain('Agent workspace');
    expect(labels(roles)).toContain('Refer to Nidhi');
    expect(JSON.stringify(buildAccountMenuItems(roles))).not.toContain('/mortgage');
  });

  it('broker (Nidhi): only My Findle + Mortgage CRM, labelled "My client files"', () => {
    const roles: NavRoles = { ...base, isBroker: true, mortgageView: 'broker' };
    expect(buildAccountMenuItems(roles)).toEqual([
      { href: '/', label: 'My Findle', sub: 'Search homes' },
      { href: '/mortgage', label: 'Mortgage CRM', sub: 'My client files' },
    ]);
  });

  it('admin (no TEST broker): CRM first + Admin both → /crm, pipeline-counts label', () => {
    const roles: NavRoles = { ...base, isAdmin: true, mortgageView: 'admin-counts' };
    const items = buildAccountMenuItems(roles);
    // Sam Dec 23, 2026: CRM visible first in Account dropdown, admin only.
    expect(items[0]).toEqual({ href: '/crm', label: 'CRM', sub: 'Findle CRM — leads & agents' });
    expect(hrefs(roles)).toEqual([
      '/crm', '/', '/my', '/finance', '/agents/workspace', '/mortgage', '/crm',
    ]);
    expect(items.find((i) => i.href === '/mortgage')?.sub).toBe('Pipeline counts');
    expect(items.find((i) => i.href === '/agents/workspace')?.sub).toBe('As Sam the agent');
    expect(items.every((i) => i.href !== '/admin')).toBe(true);
    expect(JSON.stringify(items)).not.toContain("Nidhi's");
  });

  it('admin + TEST broker linked: mortgage label flips to the test-file view', () => {
    const roles: NavRoles = { ...base, isAdmin: true, isBroker: true, mortgageView: 'broker' };
    const items = buildAccountMenuItems(roles);
    expect(items.find((i) => i.href === '/mortgage')?.sub).toBe('Test file — broker view');
    // Admin keeps the client surfaces even while TEST-linked (§2.3.1).
    expect(hrefs(roles)).toContain('/my');
    expect(hrefs(roles)).toContain('/finance');
  });

  it('admin + active agent profile: workspace labelled for Sam, no Refer to Nidhi', () => {
    const roles: NavRoles = { ...base, isAdmin: true, agentStatus: 'active', mortgageView: 'admin-counts' };
    const items = buildAccountMenuItems(roles);
    expect(items.find((i) => i.href === '/agents/workspace')?.sub).toBe('As Sam the agent');
    expect(labels(roles)).not.toContain('Refer to Nidhi');
  });

  it('no item ever links to bare /admin (404) or mentions another person', () => {
    const all: NavRoles[] = [
      base,
      { ...base, agentStatus: 'pending' },
      { ...base, agentStatus: 'active' },
      { ...base, isBroker: true, mortgageView: 'broker' },
      { ...base, isAdmin: true, mortgageView: 'admin-counts' },
      { ...base, isAdmin: true, isBroker: true, mortgageView: 'broker' },
    ];
    for (const roles of all) {
      for (const item of buildAccountMenuItems(roles)) {
        expect(item.href).not.toBe('/admin');
        expect(item.label).not.toContain("Nidhi's");
        expect(item.sub).not.toContain("Nidhi's");
      }
    }
  });
});
