// Google Search Console + GA4 (SEO master Phase 2, Dec 25, 2026).
// Server-only. Service-account auth (RS256 JWT via Node crypto, no
// new dependency), read-only scopes. Until Sam grants the service
// account access in Search Console + GA4 and the env vars below are
// set in Vercel, every function reports "not_configured" — the admin
// dashboard shows that honestly and never invents numbers.
//
// Env (server-only, never NEXT_PUBLIC_, values only in Vercel):
//   GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY
//   GSC_SITE_URL (exact property, e.g. sc-domain:findle.global)
//   GA4_PROPERTY_ID (numeric, not the G-XXXX measurement ID)
import { createSign } from "crypto";
import { isPriorityKeyword, keywordPositionGroup } from "./indexing-eligibility";

export type GoogleSeoStatus =
  | { state: "not_configured"; missing: string[] }
  | { state: "configured" };

export function googleSeoStatus(env: NodeJS.ProcessEnv = process.env): GoogleSeoStatus {
  const missing = [
    "GOOGLE_SERVICE_ACCOUNT_EMAIL",
    "GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY",
    "GSC_SITE_URL",
    "GA4_PROPERTY_ID",
  ].filter((k) => !(env[k] || "").trim());
  return missing.length ? { state: "not_configured", missing } : { state: "configured" };
}

const b64url = (input: string | Buffer) =>
  Buffer.from(input).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export function buildServiceAccountJwt(
  email: string, privateKeyPem: string, scopes: string[], nowSeconds: number,
): string {
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({
    iss: email,
    scope: scopes.join(" "),
    aud: "https://oauth2.googleapis.com/token",
    iat: nowSeconds,
    exp: nowSeconds + 3600,
  }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const signature = b64url(signer.sign(privateKeyPem.replace(/\\n/g, "\n")));
  return `${header}.${claims}.${signature}`;
}

async function accessToken(scopes: string[]): Promise<string> {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || "";
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || "";
  const jwt = buildServiceAccountJwt(email, key, scopes, Math.floor(Date.now() / 1000));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  if (!res.ok) throw new Error(`Google token exchange failed (${res.status})`);
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) throw new Error("Google token exchange returned no token");
  return data.access_token;
}

export interface GscRow { keys?: string[]; clicks: number; impressions: number; ctr: number; position: number }

export async function querySearchAnalytics(opts: {
  startDate: string; endDate: string; dimensions: string[]; rowLimit?: number;
}): Promise<GscRow[]> {
  if (googleSeoStatus().state !== "configured") return [];
  const token = await accessToken(["https://www.googleapis.com/auth/webmasters.readonly"]);
  const site = encodeURIComponent(process.env.GSC_SITE_URL || "");
  const res = await fetch(
    `https://www.googleapis.com/webmasters/v3/sites/${site}/searchAnalytics/query`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ...opts, rowLimit: opts.rowLimit ?? 1000, dataState: "final" }),
    },
  );
  if (!res.ok) throw new Error(`Search Console query failed (${res.status})`);
  const data = (await res.json()) as { rows?: GscRow[] };
  return data.rows ?? [];
}

export async function runGa4Report(opts: {
  startDate: string; endDate: string; dimensions: string[]; metrics: string[]; limit?: number;
}): Promise<unknown> {
  if (googleSeoStatus().state !== "configured") return null;
  const token = await accessToken(["https://www.googleapis.com/auth/analytics.readonly"]);
  const res = await fetch(
    `https://analyticsdata.googleapis.com/v1beta/properties/${process.env.GA4_PROPERTY_ID}:runReport`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        dateRanges: [{ startDate: opts.startDate, endDate: opts.endDate }],
        dimensions: opts.dimensions.map((name) => ({ name })),
        metrics: opts.metrics.map((name) => ({ name })),
        limit: opts.limit ?? 100,
      }),
    },
  );
  if (!res.ok) throw new Error(`GA4 report failed (${res.status})`);
  return res.json();
}

// Pure aggregation for the admin dashboard (fixture-testable).
export function summarizeGsc(rows: GscRow[]) {
  const clicks = rows.reduce((a, r) => a + r.clicks, 0);
  const impressions = rows.reduce((a, r) => a + r.impressions, 0);
  const weightedPosition = impressions
    ? rows.reduce((a, r) => a + r.position * r.impressions, 0) / impressions
    : 0;
  const groups: Record<string, number> = { "1-3": 0, "4-10": 0, "11-20": 0, "21-50": 0, "51-100": 0 };
  for (const r of rows) groups[keywordPositionGroup(r.position)]++;
  return {
    clicks, impressions,
    ctr: impressions ? clicks / impressions : 0,
    averagePosition: weightedPosition,
    groups,
    priority: rows.filter((r) => isPriorityKeyword(r.position))
      .sort((a, b) => b.impressions - a.impressions),
  };
}
