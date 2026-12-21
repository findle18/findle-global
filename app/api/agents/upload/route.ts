// Findle Experts — Social layer video upload (2026-11-25).
// POST /api/agents/upload — mints a signed Supabase Storage upload URL
// for one agent video. DELETE removes an upload that was never published.
//
// Why a signed URL instead of receiving the file here: Vercel serverless
// functions cap request bodies at 4.5 MB on the Hobby plan, so a route
// that accepted a 100 MB video would fail on every real phone clip. The
// route below is still the gatekeeper — it authenticates the caller,
// verifies they own the agent profile (or are an admin), and validates
// the declared filename/size before minting — but the bytes travel
// browser → Supabase Storage directly, never through Vercel.
//
// Files land in the public `images` bucket under agent-media/<agent_id>/,
// the same bucket the Coming Soon placeholder and share cards already
// use. Posts are public, so their media is public-read by design.
// Only the signed-in owner (or an admin) can mint a URL for an agent.
import { NextResponse } from 'next/server';
import {
  authedClient,
  isAdmin,
  serviceRoleClient,
} from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import {
  AUDIO_EXTENSIONS,
  MAX_AUDIO_BYTES,
  MAX_VIDEO_BYTES,
  VIDEO_EXTENSIONS,
} from '../../../../lib/agents';
import {
  AGENT_STORAGE_QUOTA_BYTES,
  formatBytes,
  storageQuotaStatus,
} from '../../../../lib/agent-side';

export const dynamic = 'force-dynamic';

const BUCKET = 'images';
const MAX_VIDEO_MB = Math.round(MAX_VIDEO_BYTES / (1024 * 1024));
const MAX_AUDIO_MB = Math.round(MAX_AUDIO_BYTES / (1024 * 1024));

function publicObjectUrl(path: string): string {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co').replace(/\/$/, '');
  return `${base}/storage/v1/object/public/${BUCKET}/${path}`;
}

function safeFileName(raw: string, allowed: readonly string[]): string | null {
  const base = raw.split(/[\\/]/).pop() || '';
  const clean = base.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^\.+/, '');
  if (!clean || clean.length > 120) return null;
  const ext = clean.split('.').pop()?.toLowerCase() || '';
  if (!(allowed as readonly string[]).includes(ext)) return null;
  return clean;
}

/**
 * Verifies the bearer token and that the caller may upload for this agent:
 * the profile's owner, or an admin (admins post as Sam when they have no
 * profile of their own — same rule as the Studio gate).
 */
async function authorize(req: Request, agentId: string) {
  const auth = req.headers.get('authorization');
  if (!auth) return { error: 'Missing Authorization header.', status: 401 };
  const sb = authedClient(req);
  const { data, error } = await sb.auth.getUser();
  if (error || !data?.user) return { error: 'Invalid or expired session.', status: 401 };
  const user = data.user;
  const { data: profile, error: profileError } = await sb
    .from('agent_profiles')
    .select('id, user_id')
    .eq('id', agentId)
    .maybeSingle();
  if (profileError || !profile) return { error: 'Agent profile not found.', status: 404 };
  if (profile.user_id !== user.id && !isAdmin(user)) {
    return { error: 'Only the agent (or an admin) can upload for this profile.', status: 403 };
  }
  return { user };
}

/**
 * Sums the bytes an agent already stores under agent-media/<agent_id>/
 * (root + the audio/ subfolder). Storage list pages at 1,000 entries;
 * folder entries carry no size and are recursed into one level.
 */
async function agentStorageUsage(
  service: NonNullable<ReturnType<typeof serviceRoleClient>>,
  agentId: string,
): Promise<{ usedBytes: number; fileCount: number }> {
  let usedBytes = 0;
  let fileCount = 0;
  async function walk(prefix: string, depth: number): Promise<void> {
    let offset = 0;
    for (;;) {
      const { data, error } = await service.storage
        .from(BUCKET)
        .list(prefix, { limit: 1000, offset });
      if (error || !data) return;
      for (const entry of data as { name: string; metadata?: { size?: number } | null }[]) {
        const size = entry.metadata?.size;
        if (typeof size === 'number') {
          usedBytes += size;
          fileCount += 1;
        } else if (depth < 2 && entry.name && !entry.name.includes('.')) {
          await walk(`${prefix}/${entry.name}`, depth + 1);
        }
      }
      if (data.length < 1000) return;
      offset += data.length;
    }
  }
  await walk(`agent-media/${agentId}`, 0);
  return { usedBytes, fileCount };
}

/** GET /api/agents/upload?agentId=… — quota usage for the Studio. */
export async function GET(req: Request) {
  const agentId = new URL(req.url).searchParams.get('agentId') || '';
  if (!agentId) return NextResponse.json({ error: 'agentId is required.' }, { status: 400 });
  const auth = await authorize(req, agentId);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const service = serviceRoleClient();
  if (!service) {
    return NextResponse.json({ error: 'Upload service is not configured.' }, { status: 503 });
  }
  const usage = await agentStorageUsage(service, agentId);
  return NextResponse.json({
    usedBytes: usage.usedBytes,
    fileCount: usage.fileCount,
    quotaBytes: AGENT_STORAGE_QUOTA_BYTES,
    remainingBytes: Math.max(0, AGENT_STORAGE_QUOTA_BYTES - usage.usedBytes),
  });
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/agents/upload:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  let body: { agentId?: unknown; fileName?: unknown; fileSize?: unknown; fileType?: unknown; kind?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const agentId = typeof body.agentId === 'string' ? body.agentId : '';
  const fileName = typeof body.fileName === 'string' ? body.fileName : '';
  const fileSize = typeof body.fileSize === 'number' ? body.fileSize : NaN;
  const fileType = typeof body.fileType === 'string' ? body.fileType : '';
  const kind = body.kind === 'audio' ? 'audio' : 'video';
  if (!agentId) return NextResponse.json({ error: 'agentId is required.' }, { status: 400 });

  const auth = await authorize(req, agentId);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const allowed = kind === 'audio' ? AUDIO_EXTENSIONS : VIDEO_EXTENSIONS;
  const maxBytes = kind === 'audio' ? MAX_AUDIO_BYTES : MAX_VIDEO_BYTES;
  const maxMb = kind === 'audio' ? MAX_AUDIO_MB : MAX_VIDEO_MB;
  const safe = safeFileName(fileName, allowed);
  if (!safe) {
    return NextResponse.json(
      { error: `${kind === 'audio' ? 'Audio' : 'Video'} file must end in .${allowed.join(', .')}.` },
      { status: 400 },
    );
  }
  if (!fileType.startsWith(kind === 'audio' ? 'audio/' : 'video/')) {
    return NextResponse.json({ error: `File must be ${kind === 'audio' ? 'audio' : 'a video'}.` }, { status: 400 });
  }
  if (!Number.isFinite(fileSize) || fileSize < 1) {
    return NextResponse.json({ error: 'fileSize is required.' }, { status: 400 });
  }
  if (fileSize > maxBytes) {
    return NextResponse.json(
      { error: `${kind === 'audio' ? 'Audio' : 'Video'} is larger than the ${maxMb} MB limit.` },
      { status: 413 },
    );
  }

  const service = serviceRoleClient();
  if (!service) {
    return NextResponse.json({ error: 'Upload service is not configured.' }, { status: 503 });
  }

  // Per-agent storage quota (Phase 2): existing usage under
  // agent-media/<agent_id>/ plus the new file must fit the cap.
  // The declared size is checked here; the Studio also validates the
  // real file before uploading. A signed-in agent can only mint for
  // their own folder, so the sum below is always their own usage.
  const usage = await agentStorageUsage(service, agentId);
  const quota = storageQuotaStatus(usage.usedBytes, fileSize);
  if (!quota.allowed) {
    return NextResponse.json(
      {
        error: `Storage quota exceeded: you have used ${formatBytes(usage.usedBytes)} of ${formatBytes(quota.quotaBytes)}. Remove an upload to free space.`,
        usedBytes: usage.usedBytes,
        quotaBytes: quota.quotaBytes,
        remainingBytes: quota.remainingBytes,
      },
      { status: 413 },
    );
  }

  const subfolder = kind === 'audio' ? 'audio/' : '';
  const path = `agent-media/${agentId}/${subfolder}${Date.now()}-${safe}`;
  const { data, error } = await service.storage
    .from(BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data?.signedUrl) {
    return NextResponse.json(
      { error: error?.message || 'Could not create an upload URL.' },
      { status: 500 },
    );
  }
  return NextResponse.json({
    // signedUrl is already a full https://…/storage/v1/object/upload/sign/… URL.
    uploadUrl: data.signedUrl,
    path,
    publicUrl: publicObjectUrl(path),
    fileName: safe,
    fileSize,
  });
}

export async function DELETE(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/agents/upload:delete' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  let body: { agentId?: unknown; path?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const agentId = typeof body.agentId === 'string' ? body.agentId : '';
  const path = typeof body.path === 'string' ? body.path : '';
  if (!agentId || !path) {
    return NextResponse.json({ error: 'agentId and path are required.' }, { status: 400 });
  }
  // Never delete outside this agent's own upload folder.
  if (path !== `agent-media/${agentId}/${path.split('/').pop()}` || !path.startsWith(`agent-media/${agentId}/`)) {
    return NextResponse.json({ error: 'Path is outside this agent’s uploads.' }, { status: 400 });
  }

  const auth = await authorize(req, agentId);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const service = serviceRoleClient();
  if (!service) {
    return NextResponse.json({ error: 'Upload service is not configured.' }, { status: 503 });
  }
  const { error } = await service.storage.from(BUCKET).remove([path]);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ removed: true });
}
