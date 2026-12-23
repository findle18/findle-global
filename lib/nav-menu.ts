// lib/nav-menu.ts — role-filtered account-menu items (navigation
// scenario plan, 2026-11-28, §2.2).
//
// Pure function, unit-tested in tests/nav-menu.test.ts. The menu is UX
// only — every page and API route keeps its own gate; a hidden item is
// never the only protection, and a shown item never bypasses a gate.
// Menu sub-labels name the user's OWN work ("My client files",
// "Pipeline counts"), never another person's. "Sign out" is rendered by
// the menu component itself, not by this list.

import type { NavRoles } from './nav-roles';

export interface AccountMenuItem {
  href: string;
  label: string;
  sub: string;
}

export function buildAccountMenuItems(roles: NavRoles): AccountMenuItem[] {
  const items: AccountMenuItem[] = [];
  // Sam (Dec 23, 2026): CRM must be visible in the Account dropdown —
  // it was buried last (below the fold on phone). Admin/Sam role only,
  // first item, plain "CRM" label. Server-resolved role only; the
  // /crm page and its APIs keep their own gates.
  if (roles.isAdmin) {
    items.push({ href: '/crm', label: 'CRM', sub: 'Findle CRM — leads & agents' });
  }
  items.push({ href: '/', label: 'My Findle', sub: 'Search homes' });

  // A broker with no other role (Nidhi) sees only her own workspace —
  // no client surfaces. Every other role keeps them (plan §2.2).
  const isBrokerOnly = roles.isBroker && roles.agentStatus === null && !roles.isAdmin;
  if (!isBrokerOnly) {
    items.push(
      { href: '/my', label: 'Saved homes', sub: 'Saved homes & deals' },
      { href: '/finance', label: 'Finance', sub: 'Calculators & rates' },
    );
  }

  if (roles.agentStatus === 'pending') {
    items.push(
      { href: '/agents/workspace', label: 'Agent workspace — pending', sub: 'Application pending' },
      { href: '/agents/signup', label: 'Application pending', sub: 'Agent application status' },
    );
  } else if (roles.agentStatus === 'active') {
    items.push({
      href: '/agents/workspace',
      label: 'Agent workspace',
      // Admin opens the workspace as Sam the agent (loadAgentGate falls
      // back to the samsharma profile, plan §2.3.3).
      sub: roles.isAdmin ? 'As Sam the agent' : 'Today · Pipeline · Deals',
    });
    if (!roles.isAdmin) {
      // D6: agents refer clients to Nidhi via the public Finance page —
      // never a CRM link.
      items.push({ href: '/finance', label: 'Refer to Nidhi', sub: 'Mortgage intro via Finance' });
    }
  } else if (roles.isAdmin) {
    // Admin without an agent profile: the agent gate falls back to Sam's
    // samsharma profile, so the workspace still opens (§2.3.3).
    items.push({ href: '/agents/workspace', label: 'Agent workspace', sub: 'As Sam the agent' });
  } else if (!isBrokerOnly) {
    items.push({ href: '/agents/signup', label: 'Become an agent', sub: 'Join Findle Experts' });
  }

  if (roles.isBroker && !roles.isAdmin) {
    items.push({ href: '/mortgage', label: 'Mortgage CRM', sub: 'My client files' });
  } else if (roles.isAdmin) {
    // Label names the effective view (§2.3.1): while Sam's account is
    // linked to the TEST broker row he sees the broker workspace; after
    // the TEST broker is deleted before launch he sees pipeline counts.
    items.push({
      href: '/mortgage',
      label: 'Mortgage CRM',
      sub: roles.mortgageView === 'broker' ? 'Test file — broker view' : 'Pipeline counts',
    });
  }

  if (roles.isAdmin) {
    // D1: "Admin" opens /crm — never bare /admin (404). The CRM entry
    // itself is first in the menu (above); Admin stays as the second
    // entry to the same destination (plan matrix §2.2).
    items.push({ href: '/crm', label: 'Admin', sub: 'Site admin' });
  }

  return items;
}
