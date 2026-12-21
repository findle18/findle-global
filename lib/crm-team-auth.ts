// Server-only CRM team gate shared by paginated CRM APIs.
import { authedClient, serviceRoleClient } from './supabase';
import { isActiveTeamRole } from './crm-workspace';
import type { TeamMemberLite } from './crm-server-page';

export async function requireCrmTeam(req: Request) {
  if (!req.headers.get('authorization')) return null;
  const { data } = await authedClient(req).auth.getUser();
  if (!data?.user) return null;
  const svc = serviceRoleClient();
  if (!svc) return null;
  const { data: member } = await svc.from('crm_team_members')
    .select('user_id,email,role,vertical').eq('user_id', data.user.id).maybeSingle();
  if (!member || !isActiveTeamRole(member.role)) return null;
  return { user: data.user, member: member as TeamMemberLite, svc };
}
