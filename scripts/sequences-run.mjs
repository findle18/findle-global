#!/usr/bin/env node
/**
 * scripts/sequences-run.mjs — follow-up sequences runner, CRM item 2 (2026-11-26).
 *
 * Same runner as /api/admin/sequences/run (lib/sequences-runner.ts).
 * Same data, same API shape. The runner is bundled on the fly with
 * the repo's esbuild (Node's type-stripping cannot resolve the
 * extensionless relative imports the Next.js tree uses), then run
 * from the bundle. No repo source is changed by the bundling.
 *
 *   node scripts/sequences-run.mjs            -> dry-run (default): prints
 *                                              the planned enrolments and
 *                                              reminder tasks, writes NOTHING.
 *   node scripts/sequences-run.mjs --dry-run  -> same as above.
 *   node scripts/sequences-run.mjs --live --confirm-live
 *                                           -> live run, ONLY when the
 *                                              env var FINDLE_SEQUENCES_LIVE=1
 *                                              is also set. A live run
 *                                              needs Sam's explicit go
 *                                              per run; this script
 *                                              refuses otherwise.
 *
 * A live run writes enrolment rows and crm_tasks reminder rows only.
 * It NEVER sends a message or an email: sequences create reminders,
 * the agent writes and sends in their own words.
 *
 * Output is counts + enrolments/tasks (lead id, sequence name, step,
 * due date). No personal lead data (no names, emails or phones) is
 * ever printed. The consent gate is enforced in the fetch query AND
 * in the engine, so consent-false rows can never be enrolled.
 *
 * Reads the Supabase URL from .env.local and the service-role key via
 * sb_api.py (same pattern as lead-notify.py / routing-run.mjs).
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SB_API = '/home/hatch/workspace/custom-connectors/custom.supabase/bin/sb_api.py';
const PROJECT_REF = 'dtmgulknjiogxnrcutgl';
const ESBUILD = new URL('../node_modules/.bin/esbuild', import.meta.url).pathname;

function envValue(key) {
  try {
    for (const line of readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split('\n')) {
      const m = line.match(new RegExp(`^${key}=(.*)$`));
      if (m) return m[1].trim().replace(/^['"]|['"]$/g, '');
    }
  } catch {
    // .env.local missing: fall through to process env.
  }
  return process.env[key] || '';
}

function getServiceKey() {
  const out = spawnSync(
    'python3',
    [SB_API, 'GET', `/v1/projects/${PROJECT_REF}/api-keys`],
    { encoding: 'utf8', timeout: 30000 },
  );
  const lines = (out.stdout || '').split('\n').filter((l) => !l.startsWith('userConfirmation'));
  const d = JSON.parse(lines.join('\n'));
  const keys = Array.isArray(d) ? d : d.api_keys || [];
  const hit = keys.find((k) => k.name === 'service_role' && String(k.api_key || '').startsWith('eyJhbGciOi'));
  if (!hit) throw new Error('Could not fetch the service-role key via sb_api.py.');
  return hit.api_key;
}

function bundleRunner() {
  const outFile = join(tmpdir(), `sequences-runner.bundle-${process.pid}.mjs`);
  const bundled = spawnSync(
    ESBUILD,
    [
      new URL('../lib/sequences-runner.ts', import.meta.url).pathname,
      '--bundle',
      '--platform=node',
      '--format=esm',
      `--outfile=${outFile}`,
      '--log-level=error',
    ],
    { encoding: 'utf8', timeout: 60000 },
  );
  if (bundled.status !== 0) {
    throw new Error(`Could not bundle the sequences runner: ${(bundled.stderr || '').trim()}`);
  }
  return outFile;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const live = args.has('--live');
  if (live && (!args.has('--confirm-live') || process.env.FINDLE_SEQUENCES_LIVE !== '1')) {
    console.error(
      'REFUSED: a live sequences run needs BOTH --confirm-live AND FINDLE_SEQUENCES_LIVE=1, ' +
        "and Sam's explicit go for this run. Dry-run instead: node scripts/sequences-run.mjs --dry-run",
    );
    process.exit(2);
  }

  const url = envValue('NEXT_PUBLIC_SUPABASE_URL');
  if (!url) throw new Error('NEXT_PUBLIC_SUPABASE_URL is not set in .env.local.');
  process.env.NEXT_PUBLIC_SUPABASE_URL = url;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = envValue('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  process.env.SUPABASE_SERVICE_ROLE_KEY = getServiceKey();

  const bundle = bundleRunner();
  try {
    const { runSequences, getSequencesSummary } = await import(bundle);
    const summary = await getSequencesSummary();
    const result = await runSequences({ live });
    console.log(
      JSON.stringify(
        {
          dry_run: result.dry_run,
          generated_at: result.generated_at,
          hq_profile_id: result.hq_profile_id,
          enrolments_active_before: summary.active_enrolments,
          enrolments_due_now_before: summary.due_now,
          reminder_tasks_before: summary.tasks_created,
          enrolments_created: result.enrolments_created,
          enrolments_skipped: result.enrolments_skipped,
          tasks_created: result.tasks_created,
          tasks_skipped_already_open: result.tasks_skipped_already_open,
          advanced: result.advanced,
          marked_done: result.marked_done,
          errors: result.errors,
        },
        null,
        2,
      ),
    );
  } finally {
    try {
      unlinkSync(bundle);
    } catch {
      // Temporary bundle cleanup is best-effort.
    }
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
