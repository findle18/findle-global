// Shared in-memory per-IP rate limiter (QA Stage 3+4, P1-6).
//
// Fixed-window counters keyed by client IP + route. Single-instance and
// dev-server only: under multi-instance Vercel production the counters are
// per instance, so this is a cost/abuse brake, not a hard global quota.
// Limits are deliberately stricter on the Groq-backed AI routes than on
// the read-only geo/places proxies. OTP send keeps its own per-phone
// 3/hr limit in app/api/otp/send and is not wrapped here.

export interface RateLimitOptions {
  /** Max requests allowed inside the window. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
  /** Route label, namespacing the counter (e.g. "api/ask"). */
  keyPrefix: string;
}

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown';
  return req.headers.get('x-real-ip')?.trim() || 'unknown';
}

export interface RateLimitResult {
  allowed: boolean;
  /** Seconds until the window resets (0 when allowed). */
  retryAfterSec: number;
  limit: number;
  remaining: number;
}

export function checkRateLimit(req: Request, opts: RateLimitOptions): RateLimitResult {
  const key = `${opts.keyPrefix}:${clientIp(req)}`;
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + opts.windowMs });
    return { allowed: true, retryAfterSec: 0, limit: opts.limit, remaining: opts.limit - 1 };
  }
  if (bucket.count < opts.limit) {
    bucket.count += 1;
    return {
      allowed: true,
      retryAfterSec: 0,
      limit: opts.limit,
      remaining: opts.limit - bucket.count,
    };
  }
  return {
    allowed: false,
    retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    limit: opts.limit,
    remaining: 0,
  };
}

/** 429 JSON response with a Retry-After header. */
export function rateLimitedResponse(retryAfterSec: number) {
  return new Response(
    JSON.stringify({ error: 'Too many requests — please slow down and try again shortly.' }),
    {
      status: 429,
      headers: {
        'Content-Type': 'application/json',
        'Retry-After': String(retryAfterSec),
      },
    },
  );
}

/** Test helper: clears all in-memory buckets (used by the local burst test). */
export function __clearRateLimitBucketsForTests() {
  buckets.clear();
}
