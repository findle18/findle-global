-- MLS sync health monitoring (Repair Round 3 preview, Dec 18 2026).
-- NOT applied by the preview: apply on Sam's go, together with
-- installing the R3 mls_sync.py over the live copy. The script falls
-- back to the legacy state columns until this lands, so order is
-- safe either way.
--
-- Why: on Dec 18 the badge read "checked 2 h ago · refresh delayed"
-- and nothing distinguished the three causes: jobs paused for a
-- deploy (no attempts), delta lock-skipping during the 6h full run
-- (normal), or a failing sync (attempts + errors). last_checked_at
-- alone cannot tell them apart. These columns can:
--   last_attempt_at      every success AND failure stamps it
--   last_error           truncated, token-free failure text
--   consecutive_failures reset to 0 on the next success
alter table public.mls_sync_state
  add column if not exists last_attempt_at timestamptz,
  add column if not exists last_error text,
  add column if not exists consecutive_failures int not null default 0;
