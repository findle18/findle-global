// app/components/nova-kit/NovaKit.tsx — shared Nova design-system kit.
//
// Generic, reusable components for the mortgage CRM and (later) the
// Findle CRM. Nothing here is mortgage-specific: every component renders
// from its props, every button is a real link or onClick, every chart is
// pure SVG computed from its data. No new dependencies.
//
// Visual spec: ~/workspace/findle-qa/mortgage-crm-2026-11-27/nova-design-reference.md
// Styles live in ./nova-kit.css (imported once by app/mortgage/layout.tsx).
'use client';

import React, { useId, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

/* ------------------------------------------------------------------ types */

export type NovaNavItem = {
  label: string;
  href: string;
  /** Small icon node (emoji-free: pass an SVG or a text glyph). */
  icon?: React.ReactNode;
  /** When omitted, the current pathname decides. */
  active?: boolean;
  /** Optional group heading this item belongs under. */
  group?: string;
};

export type NovaUser = {
  name: string;
  role?: string;
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const SEARCH_ICON = (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <line x1="16.5" y1="16.5" x2="21" y2="21" />
  </svg>
);

/* ------------------------------------------------------------- sidebar */

export function NovaSidebar({
  sections,
  user,
  logo,
  onCollapse,
}: {
  sections: NovaNavItem[];
  user: NovaUser;
  /** Logo slot; defaults to a blue "F" mark + "Findle Mortgage". */
  logo?: React.ReactNode;
  onCollapse?: (collapsed: boolean) => void;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    onCollapse?.(next);
  };

  const isActive = (item: NovaNavItem): boolean => {
    if (typeof item.active === 'boolean') return item.active;
    if (!pathname) return false;
    if (item.href === '/mortgage') return pathname === '/mortgage';
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  let lastGroup: string | undefined;
  const nav: React.ReactNode[] = [];
  sections.forEach((item, i) => {
    if (item.group && item.group !== lastGroup) {
      lastGroup = item.group;
      nav.push(
        <div key={`g-${item.group}`} className="nova-nav-group">
          {item.group}
        </div>,
      );
    }
    nav.push(
      <Link
        key={`${item.href}-${i}`}
        href={item.href}
        className={`nova-nav-link${isActive(item) ? ' nova-nav-link--active' : ''}`}
        aria-current={isActive(item) ? 'page' : undefined}
      >
        {item.icon ? <span className="nova-nav-link__icon">{item.icon}</span> : null}
        <span className="nova-nav-link__label">{item.label}</span>
      </Link>,
    );
  });

  return (
    <aside className={`nova-sidebar${collapsed ? ' nova-sidebar--collapsed' : ''}`}>
      <div className="nova-sidebar__logo">
        {logo ?? (
          <>
            <span className="nova-sidebar__logo-mark">F</span>
            <span className="nova-sidebar__logo-text">Findle Mortgage</span>
          </>
        )}
      </div>
      {/* Way home (navigation plan, 2026-11-28, D8): "← Findle" at the
          TOP of the sidebar, above Dashboard — the desktop shell had no
          way home (only the phone-width bar did). */}
      <nav className="nova-sidebar__nav" aria-label="Mortgage workspace">
        <Link href="/" className="nova-sidebar__back">
          <span aria-hidden="true">←</span>
          <span className="nova-sidebar__back-label">Findle</span>
        </Link>
        {nav}
      </nav>
      <div className="nova-sidebar__foot">
        <div className="nova-sidebar__user">
          <span className="nova-avatar nova-avatar--sm" aria-hidden="true">
            {initials(user.name)}
          </span>
          <span className="nova-sidebar__user-meta">
            <span className="nova-sidebar__user-name">{user.name}</span>
            {user.role ? <span className="nova-sidebar__user-role">{user.role}</span> : null}
          </span>
        </div>
        <button type="button" className="nova-sidebar__collapse" onClick={toggle} aria-expanded={!collapsed}>
          <span aria-hidden="true">{collapsed ? '»' : '«'}</span>
          <span className="nova-sidebar__collapse-label">Collapse</span>
        </button>
      </div>
    </aside>
  );
}

/* ------------------------------------------------------------- topbar */

export function NovaTopbar({
  searchPlaceholder = 'Search…',
  onSearch,
  actions,
  user,
}: {
  searchPlaceholder?: string;
  /** When set, search submits through this callback instead of navigating. */
  onSearch?: (query: string) => void;
  /** Primary action buttons / pastel icon buttons slot. */
  actions?: React.ReactNode;
  user: NovaUser;
}) {
  const [query, setQuery] = useState('');

  // No onSearch: a plain GET form — navigates to /mortgage/clients?q=…
  // (the client list filters on the `q` param). No useSearchParams, so
  // no Suspense boundary is needed anywhere in the shell.
  const searchBox = (
    <div className="nova-search">
      {SEARCH_ICON}
      <input
        type="search"
        name="q"
        value={query}
        placeholder={searchPlaceholder}
        aria-label="Search"
        onChange={(e) => setQuery(e.target.value)}
      />
    </div>
  );

  return (
    <header className="nova-topbar">
      {onSearch ? (
        <form
          style={{ display: 'contents' }}
          onSubmit={(e) => {
            e.preventDefault();
            onSearch(query.trim());
          }}
        >
          {searchBox}
        </form>
      ) : (
        <form action="/mortgage/clients" method="get" style={{ display: 'contents' }}>
          {searchBox}
        </form>
      )}
      <div className="nova-topbar__actions">
        {actions}
        <div className="nova-topbar__user">
          <span className="nova-avatar" aria-hidden="true">
            {initials(user.name)}
          </span>
          <span className="nova-topbar__user-meta">
            <span className="nova-topbar__user-name">{user.name}</span>
            {user.role ? <span className="nova-topbar__user-role">{user.role}</span> : null}
          </span>
        </div>
      </div>
    </header>
  );
}

/* ------------------------------------------------------------ KPI card */

export function KpiCard({
  label,
  value,
  trend,
  icon,
}: {
  label: string;
  value: string | number;
  trend?: { pct: number; direction: 'up' | 'down' | 'flat'; label?: string };
  icon?: React.ReactNode;
}) {
  const arrow = trend?.direction === 'up' ? '▲' : trend?.direction === 'down' ? '▼' : '—';
  return (
    <div className="nova-kpi">
      <div className="nova-kpi__label">{label}</div>
      <div className="nova-kpi__row">
        <span className="nova-kpi__value">{value}</span>
        {icon ? <span className="nova-kpi__icon">{icon}</span> : null}
      </div>
      {trend ? (
        <span className={`nova-trend nova-trend--${trend.direction}`}>
          {arrow} {Math.abs(trend.pct)}%{trend.label ? ` ${trend.label}` : ''}
        </span>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------ donut */

export type DonutDatum = { label: string; value: number; color: string };

export function DonutChart({
  data,
  centerLabel,
  size = 180,
}: {
  data: DonutDatum[];
  centerLabel?: string;
  size?: number;
}) {
  const total = data.reduce((sum, d) => sum + d.value, 0);
  const r = 70;
  const c = 2 * Math.PI * r;
  let offset = 0;

  if (total <= 0) {
    return (
      <div>
        <svg className="nova-chart-svg" width={size} height={size} viewBox="0 0 180 180" role="img" aria-label="No data">
          <circle cx="90" cy="90" r={r} fill="none" stroke="#e8ecf2" strokeWidth="22" />
          <text x="90" y="95" textAnchor="middle" fontSize="13" fill="#64748b">
            No data
          </text>
        </svg>
        <div className="nova-chart-legend">
          <span className="nova-legend-item">Nothing to show yet.</span>
        </div>
      </div>
    );
  }

  const segments = data
    .filter((d) => d.value > 0)
    .map((d) => {
      const frac = d.value / total;
      const seg = (
        <circle
          key={d.label}
          cx="90"
          cy="90"
          r={r}
          fill="none"
          stroke={d.color}
          strokeWidth="22"
          strokeDasharray={`${Math.max(frac * c - 2, 0)} ${c}`}
          strokeDashoffset={-offset * c}
          transform="rotate(-90 90 90)"
        />
      );
      offset += frac;
      return seg;
    });

  return (
    <div>
      <svg className="nova-chart-svg" width={size} height={size} viewBox="0 0 180 180" role="img" aria-label={centerLabel ?? 'Breakdown chart'}>
        {segments}
        <text x="90" y="86" textAnchor="middle" fontSize="24" fontWeight="800" fill="#0f1e3d">
          {total}
        </text>
        {centerLabel ? (
          <text x="90" y="106" textAnchor="middle" fontSize="11.5" fill="#64748b">
            {centerLabel}
          </text>
        ) : null}
      </svg>
      <div className="nova-chart-legend">
        {data.map((d) => (
          <span key={d.label} className="nova-legend-item">
            <span className="nova-legend-dot" style={{ background: d.color }} />
            {d.label} · {d.value}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- bar */

export type BarDatum = { label: string; value: number };

export function BarChart({
  data,
  comparison,
}: {
  data: BarDatum[];
  /** Optional second series, rendered as grouped bars. */
  comparison?: { label: string; values: number[] };
}) {
  const gradientId = useId();
  const width = 560;
  const height = 220;
  const padL = 36;
  const padB = 28;
  const padT = 22;
  const allValues = [...data.map((d) => d.value), ...(comparison?.values ?? [])];
  const max = Math.max(1, ...allValues);
  const innerW = width - padL - 8;
  const innerH = height - padT - padB;
  const groupW = innerW / Math.max(data.length, 1);
  const barW = comparison ? Math.min(26, groupW / 3) : Math.min(44, groupW * 0.55);

  if (data.length === 0) {
    return <div className="nova-chart-empty">No data yet.</div>;
  }

  return (
    <div>
      <svg
        className="nova-chart-svg"
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label="Bar chart"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563eb" />
            <stop offset="100%" stopColor="#60a5fa" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75, 1].map((f) => {
          const y = padT + innerH * (1 - f);
          return (
            <g key={f}>
              <line x1={padL} y1={y} x2={width - 8} y2={y} stroke="#eef1f6" strokeWidth="1" />
              <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10.5" fill="#64748b">
                {Math.round(max * f)}
              </text>
            </g>
          );
        })}
        {data.map((d, i) => {
          const gx = padL + i * groupW + groupW / 2;
          const h = (d.value / max) * innerH;
          const y = padT + innerH - h;
          const compValue = comparison?.values[i] ?? null;
          const compH = compValue === null ? 0 : (compValue / max) * innerH;
          return (
            <g key={d.label}>
              <rect
                x={comparison ? gx - barW - 3 : gx - barW / 2}
                y={y}
                width={barW}
                height={Math.max(h, 0)}
                rx={4}
                fill={`url(#${gradientId})`}
              />
              {comparison && compValue !== null ? (
                <rect
                  x={gx + 3}
                  y={padT + innerH - compH}
                  width={barW}
                  height={Math.max(compH, 0)}
                  rx={4}
                  fill="#22c55e"
                />
              ) : null}
              <text x={gx} y={y - 6} textAnchor="middle" fontSize="11" fontWeight="700" fill="#0f1e3d">
                {d.value}
              </text>
              <text x={gx} y={height - 8} textAnchor="middle" fontSize="11" fill="#64748b">
                {d.label.length > 12 ? `${d.label.slice(0, 11)}…` : d.label}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="nova-chart-legend">
        <span className="nova-legend-item">
          <span className="nova-legend-dot" style={{ background: '#2563eb' }} />
          Current
        </span>
        {comparison ? (
          <span className="nova-legend-item">
            <span className="nova-legend-dot" style={{ background: '#22c55e' }} />
            {comparison.label}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ line */

export type LineDatum = { label: string; value: number };

export function LineChart({
  data,
  height = 220,
}: {
  data: LineDatum[];
  height?: number;
}) {
  const gradientId = useId();
  const width = 560;
  const padL = 36;
  const padB = 26;
  const padT = 18;
  const max = Math.max(1, ...data.map((d) => d.value));
  const innerW = width - padL - 8;
  const innerH = height - padT - padB;

  if (data.length === 0) {
    return <div className="nova-chart-empty">No data yet.</div>;
  }

  const points = data.map((d, i) => {
    const x = padL + (data.length === 1 ? innerW / 2 : (i / (data.length - 1)) * innerW);
    const y = padT + innerH - (d.value / max) * innerH;
    return { x, y, d };
  });
  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${points[points.length - 1].x.toFixed(1)},${padT + innerH} L${points[0].x.toFixed(1)},${padT + innerH} Z`;
  // Sparse date-axis labels so 30 daily points stay readable.
  const labelEvery = Math.max(1, Math.ceil(data.length / 6));

  return (
    <svg
      className="nova-chart-svg"
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      role="img"
      aria-label="Trend chart"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2563eb" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75, 1].map((f) => {
        const y = padT + innerH * (1 - f);
        return (
          <g key={f}>
            <line x1={padL} y1={y} x2={width - 8} y2={y} stroke="#eef1f6" strokeWidth="1" />
            <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10.5" fill="#64748b">
              {Math.round(max * f)}
            </text>
          </g>
        );
      })}
      <path d={areaPath} fill={`url(#${gradientId})`} />
      <path d={linePath} fill="none" stroke="#2563eb" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {points.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r="2.5" fill="#ffffff" stroke="#2563eb" strokeWidth="2" />
      ))}
      {points.map((p, i) =>
        i % labelEvery === 0 || i === points.length - 1 ? (
          <text key={i} x={p.x} y={height - 7} textAnchor="middle" fontSize="10.5" fill="#64748b">
            {p.d.label}
          </text>
        ) : null,
      )}
    </svg>
  );
}

/* -------------------------------------------------------- stage pills */

export function StagePills({
  stages,
  active,
  onSelect,
}: {
  stages: { key: string; label: string; count?: number }[];
  active: string;
  onSelect: (key: string) => void;
}) {
  return (
    <div className="nova-stage-pills" role="tablist" aria-label="Stages">
      {stages.map((s) => (
        <button
          key={s.key}
          type="button"
          role="tab"
          aria-selected={active === s.key}
          className={`nova-stage-pill${active === s.key ? ' nova-stage-pill--active' : ''}`}
          onClick={() => onSelect(s.key)}
        >
          {s.label}
          {typeof s.count === 'number' ? <span className="nova-stage-pill__count">{s.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

/* ----------------------------------------------------------- button */

export function NovaButton({
  variant = 'primary',
  href,
  onClick,
  icon,
  size,
  type = 'button',
  disabled = false,
  children,
}: {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  href?: string;
  onClick?: () => void;
  icon?: React.ReactNode;
  size?: 'sm';
  type?: 'button' | 'submit';
  /** Disabled buttons keep a legible (AA-passing) colour pair via the
      kit's :disabled rules instead of greying out — see nova-kit.css. */
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const className = `nova-btn nova-btn--${variant}${size === 'sm' ? ' nova-btn--sm' : ''}${disabled ? ' nova-btn--disabled' : ''}`;
  const inner = (
    <>
      {icon ? <span className="nova-btn__icon">{icon}</span> : null}
      {children}
    </>
  );
  if (href) {
    return (
      <Link
        href={href}
        className={className}
        aria-disabled={disabled || undefined}
        onClick={(e) => {
          if (disabled) {
            e.preventDefault();
            return;
          }
          onClick?.();
        }}
      >
        {inner}
      </Link>
    );
  }
  return (
    <button type={type} className={className} onClick={onClick} disabled={disabled} aria-disabled={disabled || undefined}>
      {inner}
    </button>
  );
}

/* -------------------------------------------------------- empty state */

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="nova-empty">
      <div className="nova-empty__icon" aria-hidden="true">
        {icon ?? (
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 12h-6l-2 3h-4l-2-3H2" />
            <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
          </svg>
        )}
      </div>
      <p className="nova-empty__title">{title}</p>
      {description ? <p className="nova-empty__desc">{description}</p> : null}
      {action ? <div className="nova-empty__action">{action}</div> : null}
    </div>
  );
}

/* ---------------------------------------------------------- skeleton */

export function Skeleton({ kind }: { kind: 'card' | 'row' | 'chart' }) {
  if (kind === 'row') {
    return (
      <div className="nova-skeleton nova-skeleton--row" aria-label="Loading">
        <div className="nova-skeleton-bar" style={{ width: 32, height: 32, borderRadius: '50%' }} />
        <div className="nova-skeleton-bar" style={{ flex: 1, height: 12 }} />
        <div className="nova-skeleton-bar" style={{ width: 64, height: 12 }} />
      </div>
    );
  }
  if (kind === 'chart') {
    return (
      <div className="nova-skeleton" aria-label="Loading chart">
        <div className="nova-skeleton-bar" style={{ width: 160, height: 14 }} />
        <div className="nova-skeleton-bar" style={{ height: 150 }} />
        <div className="nova-skeleton-bar" style={{ width: '60%', height: 12 }} />
      </div>
    );
  }
  return (
    <div className="nova-skeleton" aria-label="Loading">
      <div className="nova-skeleton-bar" style={{ width: 120, height: 12 }} />
      <div className="nova-skeleton-bar" style={{ width: 80, height: 26 }} />
      <div className="nova-skeleton-bar" style={{ width: '75%', height: 12 }} />
    </div>
  );
}

/* --------------------------------------------------------- data table */

const STAGE_TONE: { match: RegExp; tone: string }[] = [
  { match: /funded|approved|closed|complete/i, tone: 'green' },
  { match: /condition|pending|review/i, tone: 'amber' },
  { match: /declined|denied|lost|overdue/i, tone: 'red' },
  { match: /hot/i, tone: 'orange' },
  { match: /submitted|application|underwriting/i, tone: 'blue' },
  { match: /lead|new|warm/i, tone: 'purple' },
];

function stageTone(value: string): string {
  for (const entry of STAGE_TONE) {
    if (entry.match.test(value)) return entry.tone;
  }
  return 'grey';
}

export function DataTable({
  columns,
  rows,
  emptyText = 'No rows found.',
}: {
  columns: {
    key: string;
    label: string;
    align?: 'left' | 'right';
    /** Render the cell value inside a coloured stage pill. */
    kind?: 'stage';
  }[];
  rows: Record<string, React.ReactNode>[];
  emptyText?: string;
}) {
  if (rows.length === 0) {
    return <EmptyState title={emptyText} />;
  }
  return (
    <div className="nova-table-wrap">
      <table className="nova-table">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={c.align === 'right' ? 'nova-table--right' : undefined}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {columns.map((c) => {
                const cell = row[c.key];
                return (
                  <td key={c.key} className={c.align === 'right' ? 'nova-table--right' : undefined}>
                    {c.kind === 'stage' && typeof cell === 'string' ? (
                      <span className={`nova-stage-chip nova-stage-chip--${stageTone(cell)}`}>{cell}</span>
                    ) : (
                      cell
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* -------------------------------------------------------- score gauge */

export function ScoreGauge({
  value,
  label,
  sublabel,
}: {
  /** 0–100. */
  value: number;
  label: string;
  sublabel?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const color = clamped >= 70 ? '#16a34a' : clamped >= 40 ? '#d97706' : '#dc2626';
  const r = 54;
  const c = 2 * Math.PI * r;
  const filled = (clamped / 100) * c;
  return (
    <div className="nova-gauge">
      <svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label={`${label}: ${clamped} out of 100`}>
        <circle cx="70" cy="70" r={r} fill="none" stroke="#e8ecf2" strokeWidth="11" />
        <circle
          cx="70"
          cy="70"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="11"
          strokeLinecap="round"
          strokeDasharray={`${filled} ${c}`}
          transform="rotate(-90 70 70)"
        />
        <text x="70" y="68" textAnchor="middle" className="nova-gauge__value">
          {clamped}
        </text>
        <text x="70" y="86" textAnchor="middle" fontSize="11" fill="#64748b">
          / 100
        </text>
      </svg>
      <span className="nova-gauge__label">{label}</span>
      {sublabel ? <span className="nova-gauge__sub">{sublabel}</span> : null}
    </div>
  );
}
