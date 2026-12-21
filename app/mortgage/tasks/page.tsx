// app/mortgage/tasks/page.tsx — tasks + appointments across the
// broker's clients, grouped Overdue / Due today / Upcoming, with the
// client name + link, kind, and a mark-done toggle. Closing dates,
// rate-hold expiries and condition tasks surface here as reminder rows
// derived from the client file (they are not separate tasks).
// Broker-only; an admin (no broker row) sees the access-denied state.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createServerClient } from '@supabase/ssr';
import {
  getBrokerForUser,
  getMortgageClient,
  isFindleAdmin,
  listMortgageClients,
} from '../../../lib/mortgage-crm';
import { EmptyState, NovaButton } from '../../components/nova-kit/NovaKit';
import TaskToggle from './task-toggle';

async function serverSupabase() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Server Components cannot set cookies (see mortgage layout).
          }
        },
      },
    },
  );
}

function titleCase(s: string): string {
  return s.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

function formatDay(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (!y || !m || !d) return iso.slice(0, 10);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

function torontoToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

interface TaskRowView {
  id: string;
  clientId: string;
  clientName: string;
  title: string;
  kind: string;
  dueDate: string | null;
  done: boolean;
}

interface ReminderView {
  clientId: string;
  clientName: string;
  title: string;
  kind: string;
  dueDate: string;
}

const KIND_LABELS: Record<string, string> = {
  condition: 'Condition',
  rate_hold: 'Rate hold',
  closing: 'Closing',
  follow_up: 'Follow-up',
  appointment: 'Appointment',
};

function TaskItem({ task }: { task: TaskRowView }) {
  return (
    <li className="nova-list__item" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <div className="nova-list__body" style={{ flex: 1 }}>
        <div className="nova-list__title" style={{ textDecoration: task.done ? 'line-through' : 'none', color: task.done ? '#64748b' : undefined }}>
          {task.title}
        </div>
        <div className="nova-list__sub">
          <Link href={`/mortgage/clients/${task.clientId}`} style={{ color: '#2563eb' }}>{task.clientName}</Link>
          {' · '}
          {KIND_LABELS[task.kind] ?? titleCase(task.kind)}
          {task.dueDate ? ` · due ${formatDay(task.dueDate)}` : ' · no due date'}
        </div>
      </div>
      <TaskToggle clientId={task.clientId} taskId={task.id} done={task.done} />
    </li>
  );
}

function ReminderItem({ reminder }: { reminder: ReminderView }) {
  return (
    <li className="nova-list__item">
      <div className="nova-list__body">
        <div className="nova-list__title">{reminder.title}</div>
        <div className="nova-list__sub">
          <Link href={`/mortgage/clients/${reminder.clientId}`} style={{ color: '#2563eb' }}>{reminder.clientName}</Link>
          {' · '}
          {KIND_LABELS[reminder.kind] ?? titleCase(reminder.kind)} · {formatDay(reminder.dueDate)}
        </div>
      </div>
      <Link
        href={`/mortgage/clients/${reminder.clientId}?tab=tasks`}
        style={{ color: '#2563eb', fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap' }}
      >
        Add a task →
      </Link>
    </li>
  );
}

export default async function MortgageTasksPage() {
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/sign-in?next=/mortgage/tasks');

  const broker = await getBrokerForUser(user.id);
  const admin = broker ? false : await isFindleAdmin(user.id);
  if (!broker) {
    return (
      <main className="nova-content">
        <div style={{ maxWidth: 640, paddingTop: 60 }}>
          <EmptyState
            title="Tasks are broker-only"
            description={
              admin
                ? 'Findle admins see pipeline counts only — tasks belong to the broker.'
                : 'This workspace is for mortgage brokers on Findle. If you should have access, ask Sam to set it up.'
            }
            action={<NovaButton href="/mortgage">Back to dashboard</NovaButton>}
          />
        </div>
      </main>
    );
  }

  const today = torontoToday();
  const clients = await listMortgageClients(broker.brokerId);
  const details = await Promise.all(clients.map((c) => getMortgageClient(broker.brokerId, c.id)));

  const tasks: TaskRowView[] = [];
  const reminders: ReminderView[] = [];
  for (const d of details) {
    if (!d) continue;
    const name = [d.firstName, d.lastName].filter(Boolean).join(' ') || '(No name recorded)';
    for (const t of d.tasks) {
      tasks.push({
        id: t.id,
        clientId: d.id,
        clientName: name,
        title: t.title,
        kind: t.kind,
        dueDate: t.dueDate,
        done: t.done,
      });
    }
    // Derived reminders from the file itself (not separate tasks):
    // closing dates and rate-hold expiries always surface here.
    if (d.closingDate) {
      reminders.push({ clientId: d.id, clientName: name, title: 'Closing date', kind: 'closing', dueDate: d.closingDate });
    }
    if (d.rateHoldExpiry) {
      reminders.push({ clientId: d.id, clientName: name, title: 'Rate hold expires', kind: 'rate_hold', dueDate: d.rateHoldExpiry });
    }
  }

  const open = tasks.filter((t) => !t.done);
  const done = tasks.filter((t) => t.done);
  const day = (iso: string | null) => (iso ? iso.slice(0, 10) : null);
  const overdue = open.filter((t) => {
    const d = day(t.dueDate);
    return d !== null && d < today;
  });
  const dueToday = open.filter((t) => day(t.dueDate) === today);
  const upcoming = open.filter((t) => {
    const d = day(t.dueDate);
    return d === null || d > today;
  });
  const overdueReminders = reminders.filter((r) => r.dueDate.slice(0, 10) < today);
  const todayReminders = reminders.filter((r) => r.dueDate.slice(0, 10) === today);
  const upcomingReminders = reminders.filter((r) => r.dueDate.slice(0, 10) > today);

  const isEmpty = tasks.length === 0 && reminders.length === 0;

  return (
    <main className="nova-content">
      <div className="nova-page-head">
        <div>
          <h1 className="nova-page-title">Tasks &amp; Appointments</h1>
          <p className="nova-page-sub">
            {isEmpty
              ? 'No tasks yet.'
              : `${open.length} open task${open.length === 1 ? '' : 's'} · ${done.length} done · ${reminders.length} date reminder${reminders.length === 1 ? '' : 's'} from client files.`}
          </p>
        </div>
      </div>

      {isEmpty ? (
        <EmptyState
          title="No tasks yet"
          description="Add tasks from a client file's Tasks tab — conditions, rate holds, closings, follow-ups and appointments all land here."
          action={<NovaButton href="/mortgage/clients">Go to clients</NovaButton>}
        />
      ) : (
        <>
          <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
            <h2 className="nova-card__title" style={{ color: '#991b1b' }}>
              Overdue · {overdue.length}
              {overdueReminders.length > 0 ? ` (+ ${overdueReminders.length} date reminder${overdueReminders.length === 1 ? '' : 's'})` : ''}
            </h2>
            {overdue.length === 0 && overdueReminders.length === 0 ? (
              <p style={{ fontSize: 13, color: '#64748b' }}>Nothing overdue.</p>
            ) : (
              <ul className="nova-list">
                {overdue.map((t) => <TaskItem key={t.id} task={t} />)}
                {overdueReminders.map((r, i) => <ReminderItem key={`or-${r.clientId}-${i}`} reminder={r} />)}
              </ul>
            )}
          </section>

          <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
            <h2 className="nova-card__title">
              Due today · {dueToday.length}
              {todayReminders.length > 0 ? ` (+ ${todayReminders.length} date reminder${todayReminders.length === 1 ? '' : 's'})` : ''}
            </h2>
            {dueToday.length === 0 && todayReminders.length === 0 ? (
              <p style={{ fontSize: 13, color: '#64748b' }}>Nothing due today.</p>
            ) : (
              <ul className="nova-list">
                {dueToday.map((t) => <TaskItem key={t.id} task={t} />)}
                {todayReminders.map((r, i) => <ReminderItem key={`tr-${r.clientId}-${i}`} reminder={r} />)}
              </ul>
            )}
          </section>

          <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
            <h2 className="nova-card__title">Upcoming · {upcoming.length}</h2>
            {upcoming.length === 0 && upcomingReminders.length === 0 ? (
              <p style={{ fontSize: 13, color: '#64748b' }}>Nothing upcoming.</p>
            ) : (
              <ul className="nova-list">
                {upcoming.map((t) => <TaskItem key={t.id} task={t} />)}
                {upcomingReminders.map((r, i) => <ReminderItem key={`ur-${r.clientId}-${i}`} reminder={r} />)}
              </ul>
            )}
          </section>

          {done.length > 0 ? (
            <section className="nova-card" style={{ padding: 20 }}>
              <h2 className="nova-card__title">Done · {done.length}</h2>
              <ul className="nova-list">
                {done.map((t) => <TaskItem key={t.id} task={t} />)}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </main>
  );
}
