import { describe, expect, it, vi } from 'vitest';
import {
  aggregateFinanceFunnel,
  buildFinanceBuyerConfirmation,
  buildFinanceProviderAlert,
  calculateReadiness,
  deliveryRetryState,
  deliveryTimeline,
  financeInstantAlertStatus,
  notifyFinanceIntroInstant,
  sanitizeFinanceFunnelMetadata,
} from '../lib/finance-conversion';
import { maxMortgageFromPaymentCents, monthlyMortgagePaymentCents } from '../lib/finance';

describe('readiness math', () => {
  it('uses GDS/TDS capacity and the existing payment inversion', () => {
    const r = calculateReadiness({
      annualIncomeCents: 15_000_000,
      downPaymentCents: 10_000_000,
      monthlyDebtsCents: 50_000,
      ratePct: 4.79,
      amortizationYears: 25,
    });
    expect(r.grossMonthlyCents).toBe(1_250_000);
    expect(r.maxHousingCents).toBe(400_000);
    expect(r.paymentCapacityCents).toBe(400_000); // GDS binds before TDS room 500k
    expect(r.paymentRangeCents).toEqual({ low: 360_000, high: 400_000 });
    expect(r.mortgageRangeCents?.high).toBe(
      maxMortgageFromPaymentCents(400_000, 4.79, 25),
    );
    expect(r.priceRangeCents?.high).toBe((r.mortgageRangeCents?.high || 0) + 10_000_000);
    expect(
      monthlyMortgagePaymentCents(r.mortgageRangeCents?.high || 0, 4.79, 25),
    ).toBeLessThanOrEqual(400_001);
  });

  it('debts can bind through TDS and no rate means no invented price', () => {
    const r = calculateReadiness({
      annualIncomeCents: 12_000_000,
      downPaymentCents: 5_000_000,
      monthlyDebtsCents: 250_000,
      ratePct: null,
    });
    expect(r.paymentCapacityCents).toBe(190_000); // 44% of $10k - $2.5k debts
    expect(r.priceRangeCents).toBeNull();
    expect(r.assumptions.join(' ')).toContain('no rate was assumed');
  });
});

describe('privacy + funnel', () => {
  it('sanitizes funnel metadata to coarse labels only', () => {
    expect(
      sanitizeFinanceFunnelMetadata({
        source: 'project-page',
        surface: 'hero',
        project_slug: 'maya',
        income: 150000,
        email: 'a@example.com',
        downPayment: 100000,
      }),
    ).toEqual({ source: 'project-page', surface: 'hero', project_slug: 'maya' });
  });

  it('aggregates stages without double-counting intro events', () => {
    const f = aggregateFinanceFunnel({
      from: '2026-12-01',
      to: '2026-12-31',
      events: [
        { event: 'project_view', project_slug: 'maya', occurred_at: '2026-12-02' },
        { event: 'finance_cta_click', project_slug: 'maya', metadata: { source: 'project-page' }, occurred_at: '2026-12-02' },
        { event: 'readiness_start', project_slug: 'maya', metadata: { source: 'project-page' }, occurred_at: '2026-12-02' },
        { event: 'readiness_complete', project_slug: 'maya', metadata: { source: 'project-page' }, occurred_at: '2026-12-02' },
        { event: 'finance_intro', project_slug: 'maya', occurred_at: '2026-12-02' },
        { event: 'finance_booked_click', project_slug: 'maya', metadata: { source: 'readiness' }, occurred_at: '2026-12-02' },
        { event: 'finance_view', metadata: { surface: 'finance-hub', city: 'Brampton', realtor: 'sam-sharma' }, occurred_at: '2026-12-02' },
      ],
      intros: [{ source: 'project-page', project_slug: 'maya', created_at: '2026-12-02' }],
      mortgageClients: [
        { stage: 'application', source: 'project-page', project_slug: 'maya', created_at: '2026-12-03' },
        { stage: 'funded', source: 'project-page', project_slug: 'maya', created_at: '2026-12-03', funded_at: '2026-12-20' },
      ],
    });
    expect(f.totals).toEqual({
      financeViews: 1,
      projectViews: 1,
      ctaClicks: 1,
      readinessStarts: 1,
      readinessCompletes: 1,
      intros: 1,
      bookedClicks: 1,
      applications: 2,
      funded: 1,
    });
    expect(f.byProject[0].label).toBe('maya');
  });
});

describe('attribution + instant gate status', () => {
  it('keeps city/realtor/action labels, drops PII and financial keys', () => {
    expect(
      sanitizeFinanceFunnelMetadata({
        city: 'Brampton',
        realtor: 'sam-sharma',
        action: 'whatsapp',
        email: 'buyer@example.com',
        phone: '437-580-0999',
        income: 150000,
        note: 'call me at home',
      }),
    ).toEqual({ city: 'Brampton', realtor: 'sam-sharma', action: 'whatsapp' });
    expect(sanitizeFinanceFunnelMetadata({ source: 'a@b.com' })).toEqual({});
  });

  it('instant alerts fail safe unless gate and Resend key are both present', () => {
    expect(financeInstantAlertStatus({}).ready).toBe(false);
    expect(financeInstantAlertStatus({ FINANCE_INSTANT_SENDS_ENABLED: 'true' }).ready).toBe(false);
    expect(financeInstantAlertStatus({ RESEND_API_KEY: 'x' }).ready).toBe(false);
    expect(
      financeInstantAlertStatus({ FINANCE_INSTANT_SENDS_ENABLED: 'true', RESEND_API_KEY: 'x' }).ready,
    ).toBe(true);
    expect(financeInstantAlertStatus({}).blocker).toContain('15-minute');
  });
});

describe('delivery reliability', () => {
  it('requires confirmation before retrying an unknown delivery', () => {
    expect(deliveryRetryState({ status: 'failed', delivery_error: 'smtp boom' })).toMatchObject({
      canRetry: true,
      needsUnknownConfirmation: false,
    });
    expect(
      deliveryRetryState({
        status: 'failed',
        delivery_error: 'delivery state unknown, verify in Sent before resending',
      }),
    ).toMatchObject({ canRetry: true, needsUnknownConfirmation: true });
    expect(deliveryRetryState({ status: 'delivered' }).canRetry).toBe(false);
  });

  it('builds an honest timeline', () => {
    const t = deliveryTimeline({
      status: 'failed',
      created_at: '2026-12-05T00:00:00Z',
      consent_at: '2026-12-05T00:00:00Z',
      buyer_confirmation_status: 'queued',
      delivery_attempts: 2,
      last_delivery_attempt_at: '2026-12-05T00:15:00Z',
      delivery_error: 'smtp boom',
    });
    expect(t.map((x) => x.label)).toContain('Provider delivery failed');
    expect(t.map((x) => x.label)).toContain('Buyer confirmation queued');
  });
});

describe('instant notifications', () => {
  const notice = {
    name: 'Test Buyer',
    email: 'buyer@example.com',
    phone: '555-0100',
    projectTitle: 'Maya Urban Towns',
    source: 'project-page',
  };
  it('notification bodies carry contact/project/source only', () => {
    const all = buildFinanceProviderAlert(notice).text + buildFinanceBuyerConfirmation(notice).text;
    expect(all).toContain('Maya Urban Towns');
    expect(all.toLowerCase()).not.toContain('income');
    expect(all.toLowerCase()).not.toContain('down payment');
  });

  it('is gated off by default and synthetic-safe when enabled', async () => {
    const sender = vi.fn(async () => {});
    await expect(
      notifyFinanceIntroInstant(notice, { env: {}, sender }),
    ).resolves.toEqual({ provider: 'queued', buyer: 'queued' });
    await expect(
      notifyFinanceIntroInstant(notice, {
        env: { FINANCE_INSTANT_SENDS_ENABLED: 'true' },
        sender,
        claimProvider: async () => true,
        claimBuyer: async () => true,
      }),
    ).resolves.toEqual({ provider: 'synthetic', buyer: 'synthetic' });
    expect(sender).not.toHaveBeenCalled();
  });

  it('claims once and releases a definite provider failure', async () => {
    const real = { ...notice, email: 'buyer@findle.global' };
    const releaseProvider = vi.fn(async () => {});
    const sender = vi
      .fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(undefined);
    await expect(
      notifyFinanceIntroInstant(real, {
        env: { FINANCE_INSTANT_SENDS_ENABLED: 'true' },
        sender,
        claimProvider: async () => true,
        releaseProvider,
        claimBuyer: async () => true,
      }),
    ).resolves.toEqual({ provider: 'queued', buyer: 'sent' });
    expect(releaseProvider).toHaveBeenCalledOnce();
  });
});
