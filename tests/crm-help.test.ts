import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { TUTORIAL_CHAPTERS, parseRange, chapterTimeLabel } from '../lib/crm-tutorial';
const page = readFileSync('app/crm/help/page.tsx', 'utf8');
const shell = readFileSync('app/crm/CrmShell.tsx', 'utf8');
describe('crm help centre', () => {
  it('nav links Help, drops legacy WhatsApp Instant, renames Drafts inbox', () => {
    expect(shell).toContain("href: '/crm/help', label: 'Help'");
    expect(shell).not.toContain('WhatsApp Instant');
    expect(shell).toContain('Drafts inbox');
  });
  it('stuck paths cover top audit risks', () => {
    for (const s of ['no owner', 'no next actions', 'Stage looks different', 'triage is flooded', 'Finance introduction failed', 'team-only'])
      expect(page).toContain(s);
  });
  it('accurate Dec 15 rules present', () => {
    for (const s of ['manual by Sam', 'own chats only', 'finance-only', 'supervised', 'STOP and spam stay silent', 'Gated means intentionally off'])
      expect(page).toContain(s);
  });
  it('tutorial video plays in-site via gated route, not public/', () => {
    expect(page).toContain('src="/api/crm/tutorial-video"');
    expect(page).toContain('poster="/api/crm/tutorial-video?poster=1"');
    expect(page).toContain('controls playsInline preload="metadata"');
    expect(page).not.toContain('/crm-tutorial/');
    expect(existsSync('public/crm-tutorial/findle-crm-tutorial.mp4')).toBe(false);
    expect(statSync('assets/crm-tutorial/findle-crm-tutorial.mp4').size).toBeGreaterThan(1_000_000);
    expect(existsSync('assets/crm-tutorial/poster.jpg')).toBe(true);
    const route = readFileSync('app/api/crm/tutorial-video/route.ts', 'utf8');
    expect(route).toContain('crm_team_members');
    expect(route).toContain('status: 401');
    expect(route).toContain('status: 206');
    expect(readFileSync('next.config.ts', 'utf8')).toContain("'/api/crm/tutorial-video'");
  });
  it('chapters have real ascending times + steps, seek wired', () => {
    expect(TUTORIAL_CHAPTERS.length).toBe(19);
    expect(TUTORIAL_CHAPTERS[0].start).toBe(0);
    for (let i = 1; i < TUTORIAL_CHAPTERS.length; i++)
      expect(TUTORIAL_CHAPTERS[i].start).toBeGreaterThan(TUTORIAL_CHAPTERS[i - 1].start);
    for (const c of TUTORIAL_CHAPTERS) expect(c.steps.length).toBeGreaterThan(0);
    expect(chapterTimeLabel(99)).toBe('1:39');
    expect(page).toContain('seekTo(c.start)');
    expect(page).toContain('v.currentTime = start');
  });
  it('range parser: full, open, closed, suffix, invalid', () => {
    expect(parseRange(null, 1000)).toBeNull();
    expect(parseRange('bytes=0-', 1000)).toEqual({ start: 0, end: 999 });
    expect(parseRange('bytes=100-199', 1000)).toEqual({ start: 100, end: 199 });
    expect(parseRange('bytes=900-5000', 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange('bytes=-100', 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange('bytes=1000-', 1000)).toBe('invalid');
    expect(parseRange('bytes=500-400', 1000)).toBe('invalid');
    expect(parseRange('nonsense', 1000)).toBe('invalid');
  });
  it('status board snapshot labelled preview', () => {
    expect(page).toContain('Preview snapshot from the Dec 15 audit');
    expect(page).toContain('tracker bot re-checks live every 30 minutes');
  });
});
