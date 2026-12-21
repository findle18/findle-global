// Client-file interactive pieces (client components): stage strip,
// note composer, task form, details editor, plan tab. All mutations go
// through the mortgage API routes (or the plan server actions passed in
// as props); nothing here touches Supabase directly.
'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { MORTGAGE_STAGES } from '../../../../lib/mortgage-crm';
import type { MortgageCommissionRow, MortgageTaskRow } from '../../../../lib/mortgage-crm';
import { EMPLOYMENT_TYPE_LABELS, PROPERTY_TYPE_LABELS } from '../../../../lib/mortgage-intake';
import { computeCommissionCents, formatCommissionCents, formatRateBps, MORTGAGE_COMMISSION_STATUS_LABELS } from '../../../../lib/mortgage-commission';
import { NovaButton, StagePills } from '../../../components/nova-kit/NovaKit';
import TaskToggle from '../../../mortgage/tasks/task-toggle';

const INPUT: React.CSSProperties = {
  padding: '9px 12px',
  border: '1px solid #d7dce6',
  borderRadius: 8,
  fontSize: 14,
  background: '#fff',
  color: '#0f1e3d',
  width: '100%',
  boxSizing: 'border-box',
};

const FIELD: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  fontSize: 13,
  fontWeight: 600,
  color: '#33415e',
};

function titleCase(s: string): string {
  return s.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

/* ---------------------------------------------------------- stage strip */

export function StageStrip({ clientId, stage }: { clientId: string; stage: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function select(next: string) {
    if (next === stage || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/mortgage/clients/${clientId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ stage: next }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? 'Could not change the stage.');
      } else {
        router.refresh();
      }
    } catch {
      setError('Could not change the stage. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <StagePills
        stages={MORTGAGE_STAGES.map((s) => ({ key: s, label: titleCase(s) }))}
        active={stage}
        onSelect={(key) => void select(key)}
      />
      {busy ? <p style={{ fontSize: 12, color: '#64748b', margin: '6px 0 0' }}>Saving stage…</p> : null}
      {error ? <p role="alert" style={{ fontSize: 12, color: '#dc2626', margin: '6px 0 0' }}>{error}</p> : null}
    </div>
  );
}

/* -------------------------------------------------------- note composer */

export function NoteComposer({ clientId }: { clientId: string }) {
  const router = useRouter();
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (!body.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch(`/api/mortgage/clients/${clientId}/notes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ body: body.trim() }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? 'Could not save the note.');
      } else {
        setBody('');
        router.refresh();
      }
    } catch {
      setError('Could not save the note. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ marginTop: 16 }}>
      <label style={FIELD}>
        Add a note
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={4}
          placeholder="Call outcome, lender update, next step…"
          style={{ ...INPUT, resize: 'vertical' }}
        />
      </label>
      {error ? <p role="alert" style={{ fontSize: 13, color: '#dc2626' }}>{error}</p> : null}
      <div style={{ marginTop: 10 }}>
        <NovaButton onClick={save} icon={<span aria-hidden="true">＋</span>} disabled={saving || !body.trim()}>
          {saving ? 'Saving…' : 'Save note'}
        </NovaButton>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ task form */

const TASK_KIND_LABELS: Record<string, string> = {
  condition: 'Condition',
  rate_hold: 'Rate hold',
  closing: 'Closing',
  follow_up: 'Follow-up',
  appointment: 'Appointment',
};

export function TaskForm({ clientId }: { clientId: string }) {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState('follow_up');
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch(`/api/mortgage/clients/${clientId}/tasks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), kind, dueDate: dueDate || null }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? 'Could not add the task.');
      } else {
        setTitle('');
        setKind('follow_up');
        setDueDate('');
        router.refresh();
      }
    } catch {
      setError('Could not add the task. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} style={{ marginTop: 16 }}>
      <div className="nova-form-grid-3">
        <label style={FIELD}>
          Task
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Collect pay stubs" style={INPUT} required />
        </label>
        <label style={FIELD}>
          Kind
          <select value={kind} onChange={(e) => setKind(e.target.value)} style={INPUT}>
            {Object.entries(TASK_KIND_LABELS).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </label>
        <label style={FIELD}>
          Due date
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} style={INPUT} />
        </label>
      </div>
      {error ? <p role="alert" style={{ fontSize: 13, color: '#dc2626' }}>{error}</p> : null}
      <div style={{ marginTop: 10 }}>
        <NovaButton type="submit" icon={<span aria-hidden="true">+</span>} disabled={saving || !title.trim()}>
          {saving ? 'Adding…' : 'Add task'}
        </NovaButton>
      </div>
    </form>
  );
}

export function TaskRow({ clientId, task }: { clientId: string; task: MortgageTaskRow }) {
  return (
    <li className="nova-list__item" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <div className="nova-list__body" style={{ flex: 1 }}>
        <div className="nova-list__title" style={{ textDecoration: task.done ? 'line-through' : 'none', color: task.done ? '#64748b' : undefined }}>
          {task.title}
        </div>
        <div className="nova-list__sub">
          {TASK_KIND_LABELS[task.kind] ?? titleCase(task.kind)}
          {task.dueDate ? ` · due ${task.dueDate.slice(0, 10)}` : ' · no due date'}
        </div>
      </div>
      <TaskToggle clientId={clientId} taskId={task.id} done={task.done} />
    </li>
  );
}

/* ------------------------------------------------------- details editor */

export interface DetailsValues {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  source: string;
  address: string;
  city: string;
  dateOfBirth: string;
  employmentType: string;
  employer: string;
  jobTitle: string;
  propertyType: string;
  propertyPrice: string;
  downPayment: string;
  rate: string;
  amortization: string;
  income: string;
  debts: string;
  closingDate: string;
  rateHoldExpiry: string;
  renewalDate: string;
  mortgageTermYears: string;
  lenderName: string;
  // Phase 2: funded date drives the review-ask timing (7 days after
  // funding); reviewSkipped opts a file out of the review ask. Both
  // save via PATCH funded_at / review_skipped (backend route).
  fundedAt: string;
  reviewSkipped: boolean;
  marketingConsent: boolean;
  firstTime: boolean;
  tags: string;
}

export function DetailsEditor({
  clientId,
  initial,
}: {
  clientId: string;
  initial: DetailsValues;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<DetailsValues>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function set<K extends keyof DetailsValues>(key: K, value: DetailsValues[K]) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  async function save() {
    setSaving(true);
    setError('');
    const dollars = (v: string) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
    };
    const ratePct = Number(values.rate) || 0;
    try {
      const res = await fetch(`/api/mortgage/clients/${clientId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          firstName: values.firstName,
          lastName: values.lastName,
          email: values.email || null,
          phone: values.phone || null,
          source: values.source || null,
          address: values.address || null,
          city: values.city || null,
          dateOfBirth: values.dateOfBirth || null,
          // The route derives isSelfEmployed from employmentType, so the
          // document checklist stays in step with the dropdown.
          employmentType: values.employmentType || null,
          employer: values.employer || null,
          jobTitle: values.jobTitle || null,
          propertyType: values.propertyType || null,
          propertyPriceCents: dollars(values.propertyPrice),
          downPaymentCents: dollars(values.downPayment),
          contractRateBps: ratePct > 0 ? Math.round(ratePct * 100) : null,
          amortizationYears: values.amortization ? Number(values.amortization) : null,
          annualIncomeCents: dollars(values.income),
          monthlyDebtsCents: dollars(values.debts),
          closingDate: values.closingDate || null,
          rateHoldExpiry: values.rateHoldExpiry || null,
          // Renewal engine (Phase 1): the date + term + lender come
          // from the broker or the client — never invented. Marketing
          // consent is a separate timestamped choice on the server.
          renewalDate: values.renewalDate || null,
          mortgageTermYears: values.mortgageTermYears ? Number(values.mortgageTermYears) : null,
          lenderName: values.lenderName || null,
          // Phase 2: funded date + review opt-out. The route stamps
          // funded_at automatically when the stage becomes 'funded';
          // this field is the backfill for files funded before Dec 2026.
          fundedAt: values.fundedAt || null,
          reviewSkipped: values.reviewSkipped,
          marketingConsent: values.marketingConsent,
          isFirstTimeBuyer: values.firstTime,
          tags: values.tags.split(',').map((t) => t.trim()).filter(Boolean),
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? 'Could not save the details.');
      } else {
        setEditing(false);
        router.refresh();
      }
    } catch {
      setError('Could not save the details. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <NovaButton variant="secondary" size="sm" onClick={() => setEditing(true)}>
        Edit details
      </NovaButton>
    );
  }

  return (
    <div className="nova-form-grid-2" style={{ marginTop: 12 }}>
      <label style={FIELD}>First name<input value={values.firstName} onChange={(e) => set('firstName', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>Last name<input value={values.lastName} onChange={(e) => set('lastName', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>Email<input value={values.email} onChange={(e) => set('email', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>Phone<input value={values.phone} onChange={(e) => set('phone', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>Home address<input value={values.address} onChange={(e) => set('address', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>City<input value={values.city} onChange={(e) => set('city', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>Date of birth<input type="date" value={values.dateOfBirth} onChange={(e) => set('dateOfBirth', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>Source<input value={values.source} onChange={(e) => set('source', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>Tags (comma-separated)<input value={values.tags} onChange={(e) => set('tags', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>Property price ($)<input type="number" min="0" value={values.propertyPrice} onChange={(e) => set('propertyPrice', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>Down payment ($)<input type="number" min="0" value={values.downPayment} onChange={(e) => set('downPayment', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>Contract rate (%)<input type="number" min="0" step="0.01" value={values.rate} onChange={(e) => set('rate', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>Amortization (years)<input type="number" min="1" max="30" value={values.amortization} onChange={(e) => set('amortization', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>Gross annual income ($)<input type="number" min="0" value={values.income} onChange={(e) => set('income', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>Monthly debts ($)<input type="number" min="0" value={values.debts} onChange={(e) => set('debts', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>Closing date<input type="date" value={values.closingDate} onChange={(e) => set('closingDate', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>Rate-hold expiry<input type="date" value={values.rateHoldExpiry} onChange={(e) => set('rateHoldExpiry', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>Renewal date<input type="date" value={values.renewalDate} onChange={(e) => set('renewalDate', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>Mortgage term (years)<input type="number" min="1" max="30" value={values.mortgageTermYears} onChange={(e) => set('mortgageTermYears', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>Lender<input value={values.lenderName} onChange={(e) => set('lenderName', e.target.value)} placeholder="e.g. Sample Lender" style={INPUT} /></label>
      <label style={FIELD}>Funded date — for the review ask timing; backfill from your records if this file funded before Dec 2026<input type="date" value={values.fundedAt} onChange={(e) => set('fundedAt', e.target.value)} style={INPUT} /></label>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: '#33415e' }}>
        <input type="checkbox" checked={values.reviewSkipped} onChange={(e) => set('reviewSkipped', e.target.checked)} /> Skip the review ask for this file
      </label>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: '#33415e' }}>
        <input type="checkbox" checked={values.marketingConsent} onChange={(e) => set('marketingConsent', e.target.checked)} /> Marketing consent — client agreed to follow-up messages
      </label>
      <label style={FIELD}>Employment type
        <select value={values.employmentType} onChange={(e) => set('employmentType', e.target.value)} style={INPUT}>
          <option value="">Select…</option>
          {Object.entries(EMPLOYMENT_TYPE_LABELS).map(([k, label]) => (
            <option key={k} value={k}>{label}</option>
          ))}
        </select>
      </label>
      <label style={FIELD}>Employer<input value={values.employer} onChange={(e) => set('employer', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>Job title<input value={values.jobTitle} onChange={(e) => set('jobTitle', e.target.value)} style={INPUT} /></label>
      <label style={FIELD}>Property type
        <select value={values.propertyType} onChange={(e) => set('propertyType', e.target.value)} style={INPUT}>
          <option value="">Select…</option>
          {Object.entries(PROPERTY_TYPE_LABELS).map(([k, label]) => (
            <option key={k} value={k}>{label}</option>
          ))}
        </select>
      </label>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: '#33415e' }}>
        <input type="checkbox" checked={values.firstTime} onChange={(e) => set('firstTime', e.target.checked)} /> First-time buyer
      </label>
      {error ? <p role="alert" style={{ gridColumn: '1 / -1', fontSize: 13, color: '#dc2626', margin: 0 }}>{error}</p> : null}
      <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 10 }}>
        <NovaButton onClick={() => void save()} disabled={saving}>{saving ? 'Saving…' : 'Save details'}</NovaButton>
        <NovaButton variant="secondary" onClick={() => { setValues(initial); setEditing(false); }}>
          Cancel
        </NovaButton>
      </div>
    </div>
  );
}

/* ------------------------------------------------------- commission */

const COMMISSION_STATUS_KEYS = ['expected', 'paid', 'clawback', 'void'] as const;

export function CommissionSection({
  clientId,
  commission,
  commissionCount,
  defaultMortgageAmount,
}: {
  clientId: string;
  commission: MortgageCommissionRow | null;
  commissionCount: number;
  /** Suggested mortgage amount in dollars (file price − down payment),
      editable — it is the file's own figures, never an invented rate. */
  defaultMortgageAmount: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [lender, setLender] = useState(commission?.lender ?? '');
  const [mortgageAmount, setMortgageAmount] = useState(
    commission ? String(commission.mortgageAmountCents / 100) : defaultMortgageAmount,
  );
  const [ratePct, setRatePct] = useState(
    commission?.rateBps !== null && commission?.rateBps !== undefined ? String(commission.rateBps / 100) : '',
  );
  const [status, setStatus] = useState(commission?.status ?? 'expected');
  const [fundedDate, setFundedDate] = useState(commission?.fundedDate ?? '');
  const [paidDate, setPaidDate] = useState(commission?.paidDate ?? '');
  const [notes, setNotes] = useState(commission?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const amountCents = Number(mortgageAmount);
  const rateValue = ratePct.trim() === '' ? null : Number(ratePct);
  const liveAmount =
    Number.isFinite(amountCents) && amountCents >= 0 && rateValue !== null && Number.isFinite(rateValue)
      ? computeCommissionCents(Math.round(amountCents * 100), Math.round(rateValue * 100))
      : null;
  const canSave = lender.trim() !== '' && mortgageAmount.trim() !== '' && Number(mortgageAmount) >= 0 && (ratePct.trim() === '' || (Number.isFinite(rateValue) && (rateValue as number) >= 0));

  async function save() {
    if (!canSave || saving) return;
    setSaving(true);
    setError('');
    const payload = {
      lender: lender.trim(),
      mortgageAmountCents: Math.round(Number(mortgageAmount) * 100),
      rateBps: ratePct.trim() === '' ? null : Math.round(Number(ratePct) * 100),
      status,
      fundedDate: fundedDate || null,
      paidDate: paidDate || null,
      notes: notes.trim() || null,
    };
    try {
      const url = commission
        ? `/api/mortgage/commissions/${commission.id}`
        : `/api/mortgage/clients/${clientId}/commissions`;
      const res = await fetch(url, {
        method: commission ? 'PATCH' : 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? 'Could not save the commission.');
      } else {
        setEditing(false);
        router.refresh();
      }
    } catch {
      setError('Could not save the commission. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  if (!commission && !editing) {
    return (
      <div>
        <p style={{ fontSize: 13, color: '#64748b', margin: '4px 0 12px' }}>
          No commission recorded on this file yet. The rate is what the lender gave you — enter it
          per file; nothing is prefilled and no rate is assumed.
        </p>
        <NovaButton size="sm" onClick={() => setEditing(true)}>
          Add commission
        </NovaButton>
      </div>
    );
  }

  if (!editing && commission) {
    return (
      <div>
        <dl style={{ margin: 0, fontSize: 13 }}>
          {[
            ['Lender', commission.lender],
            ['Mortgage amount', formatCommissionCents(commission.mortgageAmountCents)],
            ['Rate', formatRateBps(commission.rateBps)],
            [
              'Commission',
              commission.amountCents === null
                ? 'Not set'
                : `${formatCommissionCents(commission.amountCents)}${commission.status === 'expected' ? ' (estimate only)' : ''}`,
            ],
            ['Status', MORTGAGE_COMMISSION_STATUS_LABELS[commission.status as keyof typeof MORTGAGE_COMMISSION_STATUS_LABELS] ?? commission.status],
            ['Funded', commission.fundedDate ? commission.fundedDate.slice(0, 10) : '—'],
            ['Paid', commission.paidDate ? commission.paidDate.slice(0, 10) : '—'],
          ].map(([label, value]) => (
            <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '6px 0', borderTop: '1px solid #eef1f6' }}>
              <dt style={{ color: '#64748b', textTransform: 'uppercase', fontSize: 11, letterSpacing: '0.04em' }}>{label}</dt>
              <dd style={{ margin: 0, fontWeight: 600, color: '#0f1e3d', textAlign: 'right', wordBreak: 'break-word' }}>{value}</dd>
            </div>
          ))}
        </dl>
        {commission.notes ? (
          <p style={{ fontSize: 13, color: '#475569', margin: '10px 0 0', whiteSpace: 'pre-wrap' }}>{commission.notes}</p>
        ) : null}
        {commissionCount > 1 ? (
          <p style={{ fontSize: 12, color: '#64748b', margin: '10px 0 0' }}>
            {commissionCount} commission records on this file — showing the latest.{' '}
            <Link href="/mortgage/commissions" style={{ color: '#2563eb' }}>See all →</Link>
          </p>
        ) : null}
        <div style={{ marginTop: 12 }}>
          <NovaButton variant="secondary" size="sm" onClick={() => setEditing(true)}>
            Edit commission
          </NovaButton>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <label style={FIELD}>
        Lender
        <input value={lender} onChange={(e) => setLender(e.target.value)} placeholder="e.g. Sample Lender" style={INPUT} />
      </label>
      <label style={FIELD}>
        Mortgage amount ($)
        <input type="number" min="0" value={mortgageAmount} onChange={(e) => setMortgageAmount(e.target.value)} style={INPUT} />
      </label>
      <label style={FIELD}>
        Rate (%) — leave blank if not set yet
        <input type="number" min="0" step="0.01" value={ratePct} onChange={(e) => setRatePct(e.target.value)} placeholder="e.g. 0.80" style={INPUT} />
      </label>
      <p style={{ fontSize: 13, margin: 0 }}>
        Commission: <strong>{liveAmount === null ? 'Not set' : `${formatCommissionCents(liveAmount)} (estimate only)`}</strong>
      </p>
      <label style={FIELD}>
        Status
        <select value={status} onChange={(e) => setStatus(e.target.value)} style={INPUT}>
          {COMMISSION_STATUS_KEYS.map((k) => (
            <option key={k} value={k}>{MORTGAGE_COMMISSION_STATUS_LABELS[k]}</option>
          ))}
        </select>
      </label>
      <label style={FIELD}>
        Funded date
        <input type="date" value={fundedDate} onChange={(e) => setFundedDate(e.target.value)} style={INPUT} />
      </label>
      <label style={FIELD}>
        Paid date
        <input type="date" value={paidDate} onChange={(e) => setPaidDate(e.target.value)} style={INPUT} />
      </label>
      <label style={FIELD}>
        Notes
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="e.g. Rate confirmed by lender rep, Nov 28" style={{ ...INPUT, resize: 'vertical' }} />
      </label>
      {error ? <p role="alert" style={{ fontSize: 13, color: '#dc2626', margin: 0 }}>{error}</p> : null}
      <div style={{ display: 'flex', gap: 10 }}>
        <NovaButton onClick={() => void save()} disabled={saving || !canSave}>{saving ? 'Saving…' : 'Save commission'}</NovaButton>
        <NovaButton variant="secondary" onClick={() => setEditing(false)}>Cancel</NovaButton>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- plan tab */

export interface PlanSummary {
  id: string;
  name: string;
  createdAt: string;
}

export function PlanTab({
  clientId,
  clientName,
  linkedPlan,
  otherPlans,
  createPlan,
  linkPlan,
}: {
  clientId: string;
  clientName: string;
  linkedPlan: PlanSummary | null;
  otherPlans: PlanSummary[];
  createPlan: (clientId: string) => Promise<{ ok: boolean; error?: string; planId?: string }>;
  linkPlan: (clientId: string, planId: string) => Promise<{ ok: boolean; error?: string }>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [selectedPlan, setSelectedPlan] = useState('');

  async function create() {
    setBusy(true);
    setError('');
    setMessage('');
    const result = await createPlan(clientId);
    if (!result.ok) {
      setError(result.error ?? 'Could not create the plan.');
    } else {
      setMessage('Plan created from this file’s figures and linked here.');
      router.refresh();
    }
    setBusy(false);
  }

  async function link() {
    if (!selectedPlan) return;
    setBusy(true);
    setError('');
    setMessage('');
    const result = await linkPlan(clientId, selectedPlan);
    if (!result.ok) {
      setError(result.error ?? 'Could not link the plan.');
    } else {
      setMessage('Plan linked to this file.');
      router.refresh();
    }
    setBusy(false);
  }

  return (
    <div>
      {linkedPlan ? (
        <div className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
          <h3 className="nova-card__title">Linked finance plan</h3>
          <p style={{ fontSize: 14, margin: '8px 0 4px' }}>
            <strong>{linkedPlan.name}</strong>
          </p>
          <p className="nova-card__sub" style={{ marginBottom: 12 }}>
            Created {linkedPlan.createdAt.slice(0, 10)} · linked to {clientName}
          </p>
          <NovaButton href="/finance/test-my-purchase" variant="secondary">
            Open in Test My Purchase
          </NovaButton>
        </div>
      ) : (
        <p style={{ fontSize: 14, color: '#64748b' }}>
          No finance plan is linked to this file yet. Create one from the figures on this file, or link a plan you
          already saved.
        </p>
      )}
      {message ? <p role="status" style={{ fontSize: 13, color: '#166534' }}>{message}</p> : null}
      {error ? <p role="alert" style={{ fontSize: 13, color: '#dc2626' }}>{error}</p> : null}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 12 }}>
        <NovaButton onClick={() => void create()} icon={<span aria-hidden="true">+</span>} disabled={busy}>
          {busy ? 'Working…' : linkedPlan ? 'Create a new plan from this file' : 'Create plan from this file'}
        </NovaButton>
      </div>
      {otherPlans.length > 0 ? (
        <div style={{ display: 'flex', gap: 12, marginTop: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          <label style={{ ...FIELD, minWidth: 240 }}>
            Link an existing plan
            <select value={selectedPlan} onChange={(e) => setSelectedPlan(e.target.value)} style={INPUT}>
              <option value="">Choose a plan…</option>
              {otherPlans.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <NovaButton variant="secondary" onClick={() => void link()} disabled={busy || !selectedPlan}>
            Link plan
          </NovaButton>
        </div>
      ) : null}
      <p style={{ fontSize: 12, color: '#64748b', marginTop: 16 }}>
        Plans are planning estimates only — nothing here is an approval or a pre-approval. See all plans on the{' '}
        <Link href="/mortgage/plans" style={{ color: '#2563eb' }}>Plans page</Link>.
      </p>
    </div>
  );
}

/* --------------------------------------------------- intake sheet link */

export interface IntakeLinkState {
  state: 'none' | 'sent' | 'expired' | 'submitted';
  token: string | null;
  expiresAt: string | null;
  submittedAt: string | null;
  createdAt: string | null;
}

/**
 * The shareable intake link for one client file. Creating a link (or a
 * new one) calls the broker intake route; the link itself is built from
 * this browser's origin, so it is right on preview and on production
 * without any env config. Regenerating deletes the old token, so the
 * previous link stops working — the button asks twice before doing it.
 */
export function ShareIntakeLink({ clientId, initial }: { clientId: string; initial: IntakeLinkState }) {
  const [link, setLink] = useState<IntakeLinkState>(initial);
  const [origin, setOrigin] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const url = link.token && origin ? `${origin}/intake/${link.token}` : '';

  async function create() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/mortgage/clients/${clientId}/intake`, { method: 'POST' });
      const data = (await res.json().catch(() => ({}))) as { intake?: IntakeLinkState; error?: string };
      if (!res.ok || !data.intake) {
        setError(data.error ?? 'Could not create the intake link.');
      } else {
        setLink(data.intake);
        setConfirming(false);
      }
    } catch {
      setError('Could not create the intake link. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy automatically — long-press the link to copy it manually.');
    }
  }

  const day = (iso: string | null) => (iso ? iso.slice(0, 10) : '—');

  return (
    <div>
      {link.state === 'none' ? (
        <p style={{ fontSize: 14, color: '#5b6b80', margin: '0 0 12px' }}>
          No link yet. Create one and share it with the client — they fill
          in their details on their phone and send them back into this file.
        </p>
      ) : null}
      {link.state === 'sent' ? (
        <>
          <p style={{ fontSize: 14, margin: '0 0 4px' }}>
            <strong>Link live</strong> · expires {day(link.expiresAt)}
          </p>
          <p style={{ fontSize: 13, color: '#5b6b80', margin: '0 0 12px' }}>
            Created {day(link.createdAt)}. The link works for 30 days and can
            be used once.
          </p>
          <input
            readOnly
            value={url}
            aria-label="Intake link"
            onFocus={(e) => e.target.select()}
            style={{ ...INPUT, fontSize: 13, color: '#33415e', marginBottom: 10 }}
          />
        </>
      ) : null}
      {link.state === 'expired' ? (
        <p style={{ fontSize: 14, margin: '0 0 12px' }}>
          <strong>Link expired</strong> · {day(link.expiresAt)}. Create a new
          one to share with the client.
        </p>
      ) : null}
      {link.state === 'submitted' ? (
        <p style={{ fontSize: 14, margin: '0 0 12px' }}>
          <strong>Client sent their details</strong> · {day(link.submittedAt)}.
          The details are in this file and the submission is on the Timeline.
        </p>
      ) : null}
      {error ? <p role="alert" style={{ fontSize: 13, color: '#dc2626', margin: '0 0 10px' }}>{error}</p> : null}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {link.state === 'none' || link.state === 'expired' ? (
          <NovaButton onClick={() => void create()} disabled={busy}>
            {busy ? 'Creating…' : 'Create intake link'}
          </NovaButton>
        ) : null}
        {link.state === 'sent' ? (
          <>
            <NovaButton onClick={() => void copy()} disabled={busy || !url}>
              {copied ? 'Copied!' : 'Copy link'}
            </NovaButton>
            {confirming ? (
              <NovaButton variant="danger" onClick={() => void create()} disabled={busy}>
                {busy ? 'Creating…' : 'Yes — replace the old link'}
              </NovaButton>
            ) : (
              <NovaButton variant="secondary" onClick={() => setConfirming(true)} disabled={busy}>
                New link
              </NovaButton>
            )}
          </>
        ) : null}
        {link.state === 'submitted' ? (
          confirming ? (
            <NovaButton variant="danger" onClick={() => void create()} disabled={busy}>
              {busy ? 'Creating…' : 'Yes — create a new link'}
            </NovaButton>
          ) : (
            <NovaButton variant="secondary" onClick={() => setConfirming(true)} disabled={busy}>
              New link
            </NovaButton>
          )
        ) : null}
      </div>
      {confirming && link.state !== 'none' && link.state !== 'expired' ? (
        <p style={{ fontSize: 12, color: '#5b6b80', margin: '10px 0 0' }}>
          A new link stops the old one working immediately.
        </p>
      ) : null}
    </div>
  );
}
