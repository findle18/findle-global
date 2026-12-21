import { describe, expect, it } from 'vitest';
import {
  buildLiveVisitorAlertBody, classifyFindleGPTQuery, formatSiteEventLabel,
  isAlertCooldownActive, pickAlertEvent, redactSearchQuery,
  sanitizeSearchMetadata, shouldQueueLiveVisitorAlert,
} from '../lib/search-tracking';

describe('search tracking classification + privacy', () => {
  it('classifies FindleGPT queries by category', () => {
    expect(classifyFindleGPTQuery('3-bed towns in Brampton under $900K')).toBe('project_search');
    expect(classifyFindleGPTQuery('How much cash do I need before closing?')).toBe('finance_question');
    expect(classifyFindleGPTQuery('2-bed rentals near Port Credit GO')).toBe('rental_search');
    expect(classifyFindleGPTQuery('retail commercial space in Vaughan')).toBe('commercial_search');
    expect(classifyFindleGPTQuery('what did homes sell for on my street')).toBe('resale_search');
    expect(classifyFindleGPTQuery('hello there')).toBe('general_question');
  });

  it('redacts email/phone pasted into exact search terms', () => {
    expect(redactSearchQuery('towns call 905-555-0100 or a@b.com'))
      .toBe('towns call [phone] or [email]');
  });

  it('keeps exact query for directory, strips it for FindleGPT surfaces', () => {
    expect(sanitizeSearchMetadata({
      surface: 'directory', query: 'towns in Brampton', city: 'brampton',
      beds: 3, max_price: 900000, password: 'x', nested: { a: 1 },
    })).toEqual({
      surface: 'directory', query: 'towns in Brampton', city: 'brampton',
      beds: 3, max_price: 900000,
    });
    expect(sanitizeSearchMetadata({
      surface: 'ask_findlegpt', category: 'project_search', query: 'secret exact words',
    })).toEqual({ surface: 'ask_findlegpt', category: 'project_search' });
  });

  it('formats CRM feed labels with exact search and filters', () => {
    expect(formatSiteEventLabel({
      event: 'search',
      metadata: {
        surface: 'directory', query: 'towns in Brampton', city: 'brampton',
        beds: 3, max_price: 900000,
      },
    })).toContain('“towns in Brampton”');
    expect(formatSiteEventLabel({
      event: 'search',
      metadata: { surface: 'homepage_findlegpt', category: 'finance_question' },
    })).toBe('Search · finance question · homepage findlegpt');
    expect(formatSiteEventLabel({ event: 'project_view', project_slug: 'navera' }))
      .toBe('project view · navera');
  });
});

describe('live visitor alerts', () => {
  const contact = { is_test: false, emails: ['buyer@example.invalid'] };
  const search = { event: 'search', page: '/directory', metadata: { query: 'towns' } };

  it('picks highest-intent event in a batch', () => {
    expect(pickAlertEvent([{ event: 'page_view' }, search, { event: 'project_view' }])?.event)
      .toBe('search');
    expect(pickAlertEvent([{ event: 'video_play' }])).toBeNull();
  });

  it('queues once, then cooldown blocks repeats', () => {
    const now = Date.parse('2026-12-03T23:30:00-05:00');
    expect(shouldQueueLiveVisitorAlert({
      contact, doNotContact: false, lastAlertAt: null, events: [search], now,
    }).queue).toBe(true);
    expect(isAlertCooldownActive('2026-12-03T22:30:00-05:00', now)).toBe(true);
    expect(shouldQueueLiveVisitorAlert({
      contact, doNotContact: false,
      lastAlertAt: '2026-12-03T22:30:00-05:00', events: [search], now,
    })).toMatchObject({ queue: false, reason: 'cooldown' });
    expect(isAlertCooldownActive('2026-12-03T18:00:00-05:00', now)).toBe(false);
  });

  it('never alerts for anonymous, test, do-not-contact or team contacts', () => {
    expect(shouldQueueLiveVisitorAlert({
      contact: null, doNotContact: false, events: [search],
    }).reason).toBe('anonymous');
    expect(shouldQueueLiveVisitorAlert({
      contact: { ...contact, is_test: true }, doNotContact: false, events: [search],
    }).reason).toBe('test_contact');
    expect(shouldQueueLiveVisitorAlert({
      contact, doNotContact: true, events: [search],
    }).reason).toBe('do_not_contact');
    expect(shouldQueueLiveVisitorAlert({
      contact: { is_test: false, emails: ['realty@samsharma.homes'] },
      doNotContact: false, events: [search],
    }).reason).toBe('team_contact');
  });

  it('builds an email body with activity and CRM link', () => {
    const body = buildLiveVisitorAlertBody({
      contactName: 'Synthetic Buyer', contactId: 'c1', event: search,
      atIso: '2026-12-04T04:30:00.000Z',
    });
    expect(body).toContain('Synthetic Buyer is on findle.global now.');
    expect(body).toContain('“towns”');
    expect(body).toContain('https://www.findle.global/crm/leads/c1');
  });
});
