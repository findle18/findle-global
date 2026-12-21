// CRM v2 gaps (Dec 17, 2026): Add-a-lead form + rule 9 server pagination.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  CRM_LIST_PAGE_SIZE, canSeeContactScope, contactScope, createVertical,
  pageRange, parsePage, safeSearchTerm, showingText,
} from '../lib/crm-server-page';

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('rule 9 page math', () => {
  it('45 rows page as 20/20/5 with Showing text', () => {
    const total = 45;
    const pages = [1, 2, 3].map((page) => {
      const { from, to } = pageRange(page);
      const count = Math.max(0, Math.min(total, to + 1) - from);
      return { count, text: showingText(page, count, total) };
    });
    expect(CRM_LIST_PAGE_SIZE).toBe(20);
    expect(pages.map((p) => p.count)).toEqual([20, 20, 5]);
    expect(pages[1].text).toBe('Showing 21-40 of 45');
    expect(pageRange(2)).toEqual({ from: 20, to: 39 });
  });
  it('parsePage clamps junk to 1', () => {
    expect(parsePage(null)).toBe(1);
    expect(parsePage('0')).toBe(1);
    expect(parsePage('abc')).toBe(1);
    expect(parsePage('3')).toBe(3);
  });
  it('search term strips PostgREST metacharacters', () => {
    expect(safeSearchTerm('a,b(c)%d')).toBe('a b c d');
  });
});

describe('role scope', () => {
  const owner = { user_id: 'o', email: null, role: 'owner', vertical: 'both' };
  const broker = { user_id: 'b', email: null, role: 'broker', vertical: 'finance' };
  const agent = { user_id: 'a', email: null, role: 'agent', vertical: 'realty' };
  it('owner all, broker finance, agent own/unassigned realty', () => {
    expect(contactScope(owner).kind).toBe('all');
    expect(canSeeContactScope(broker, { vertical: 'finance' })).toBe(true);
    expect(canSeeContactScope(broker, { vertical: 'realty' })).toBe(false);
    expect(canSeeContactScope(agent, { vertical: 'realty', owner_id: null })).toBe(true);
    expect(canSeeContactScope(agent, { vertical: 'realty', owner_id: 'a' })).toBe(true);
    expect(canSeeContactScope(agent, { vertical: 'realty', owner_id: 'x' })).toBe(false);
    expect(canSeeContactScope(agent, { vertical: 'finance', owner_id: 'a' })).toBe(false);
  });
  it('create vertical constrained by role', () => {
    expect(createVertical(broker, 'realty')).toBeNull();
    expect(createVertical(broker, undefined)).toBe('finance');
    expect(createVertical(agent, 'finance')).toBeNull();
    expect(createVertical(owner, 'both')).toBe('both');
  });
});

describe('gap wiring', () => {
  it('Add a lead form exists and +New points at it', () => {
    expect(existsSync(join(root, 'app/crm/leads/new/page.tsx'))).toBe(true);
    expect(read('app/crm/CrmShell.tsx')).toContain("{ href: '/crm/leads/new', label: 'Add a lead' }");
    const form = read('app/crm/leads/new/page.tsx');
    expect(form).toContain('Service-contact consent (required)');
    expect(form).toContain('Marketing consent (optional, separate)');
  });
  it('leads API: DB range + exact count, duplicate + consent guards, no send', () => {
    const api = read('app/api/crm/leads/route.ts');
    expect(api).toContain("count: 'exact'");
    expect(api).toContain('.range(from, to)');
    expect(api).toContain('validateManualAdd');
    expect(api).toContain('duplicateContactId');
    expect(api).toContain("from('crm_consents')");
    expect(api).not.toMatch(/sendMail|resend|twilio/i);
  });
  it('tasks API: DB range + exact counts', () => {
    const api = read('app/api/crm/tasks/route.ts');
    expect(api).toContain("count: 'exact'");
    expect(api).toContain('.range(from, to)');
    expect(api).toContain('priorityCounts');
  });
  it('Leads + Tasks pages no longer load the whole CRM snapshot', () => {
    expect(read('app/crm/leads/page.tsx')).not.toContain('useCrmData()');
    expect(read('app/crm/leads/page.tsx')).toContain('/api/crm/leads?');
    expect(read('app/crm/tasks/page.tsx')).not.toContain('useCrmData()');
    expect(read('app/crm/tasks/page.tsx')).toContain('/api/crm/tasks?');
  });
});
