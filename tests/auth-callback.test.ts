// tests/auth-callback.test.ts — regression tests for Issue 3 (Nov 10, 2026):
// /auth/callback must exchange the PKCE code for a session and honour
// `next`, reject open redirects, and send broken/expired links back to
// /sign-in with an explanation. The Supabase client is mocked — the
// live exchange is covered by the server-side QA probe, not here.
import { describe, it, expect, vi, beforeEach } from 'vitest';

process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'test-anon-key';

const mockExchange = vi.fn();
const mockGetUser = vi.fn(async () => ({ data: { user: null } }));
vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({
    auth: { exchangeCodeForSession: mockExchange, getUser: mockGetUser },
  }),
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({ getAll: () => [], set: () => {} }),
}));

const { GET } = await import('../app/auth/callback/route');

function locationOf(res: Response): string {
  return res.headers.get('Location') || res.headers.get('location') || '';
}

describe('GET /auth/callback', () => {
  beforeEach(() => {
    mockExchange.mockReset();
    mockGetUser.mockReset();
    mockGetUser.mockResolvedValue({ data: { user: null } });
  });

  it('exchanges a valid code and redirects to `next`', async () => {
    mockExchange.mockResolvedValue({ error: null });
    const res = await GET(
      new Request('http://localhost:3000/auth/callback?code=real-code&next=/finance/test-my-purchase'),
    );
    expect(mockExchange).toHaveBeenCalledWith('real-code');
    expect(res.status).toBeGreaterThanOrEqual(300);
    expect(res.status).toBeLessThan(400);
    expect(locationOf(res)).toBe('http://localhost:3000/finance/test-my-purchase');
  });

  it('without a code, redirects to /sign-in with auth=confirm-failed', async () => {
    const res = await GET(
      new Request('http://localhost:3000/auth/callback?next=/finance/test-my-purchase'),
    );
    expect(mockExchange).not.toHaveBeenCalled();
    expect(locationOf(res)).toContain('/sign-in?mode=signin');
    expect(locationOf(res)).toContain('auth=confirm-failed');
    expect(locationOf(res)).toContain('next=%2Ffinance%2Ftest-my-purchase');
  });

  it('on exchange error, redirects to /sign-in with auth=confirm-failed', async () => {
    mockExchange.mockResolvedValue({ error: { message: 'code expired' } });
    const res = await GET(new Request('http://localhost:3000/auth/callback?code=stale'));
    expect(locationOf(res)).toContain('auth=confirm-failed');
  });

  it('on exchange error with an existing session, honours `next` (Dec 23 double-exchange)', async () => {
    mockExchange.mockResolvedValue({ error: { message: 'code already used' } });
    mockGetUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
    const res = await GET(new Request('http://localhost:3000/auth/callback?code=used&next=/my'));
    expect(locationOf(res)).toBe('http://localhost:3000/my');
  });

  it('rejects an open-redirect `next` and falls back to /my', async () => {
    mockExchange.mockResolvedValue({ error: null });
    const res = await GET(
      new Request('http://localhost:3000/auth/callback?code=x&next=https://evil.example.com/'),
    );
    expect(locationOf(res)).toBe('http://localhost:3000/my');
  });

  it('defaults `next` to /my when absent', async () => {
    mockExchange.mockResolvedValue({ error: null });
    const res = await GET(new Request('http://localhost:3000/auth/callback?code=x'));
    expect(locationOf(res)).toBe('http://localhost:3000/my');
  });
});
