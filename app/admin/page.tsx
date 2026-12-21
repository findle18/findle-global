// app/admin/page.tsx — admin landing (navigation scenario plan,
// 2026-11-28, D1).
//
// Bare /admin had no page (branded 404) and the in-flight Workspaces
// menu linked to it — a dead link. Decision D1: "Admin" opens the
// Findle CRM (/crm), the working home of the admin area;
// /admin/add-listing stays one click away. The redirect itself needs
// no role check: /crm gates (proxy → /admin/login when signed
// out, in-page admin gate otherwise).
import { redirect } from 'next/navigation';

export default function AdminPage() {
  redirect('/crm');
}
