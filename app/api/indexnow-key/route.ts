import { indexNowKey } from '../../../lib/indexnow';
export const dynamic = 'force-dynamic';
export function GET() {
  const key = indexNowKey();
  if (!key) return new Response('not configured', { status: 404 });
  return new Response(key, { headers: { 'Content-Type': 'text/plain' } });
}
