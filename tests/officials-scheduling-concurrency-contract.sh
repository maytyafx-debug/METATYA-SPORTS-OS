#!/usr/bin/env bash
set -euo pipefail

: "${PGHOST:?PGHOST is required}"
: "${PGDATABASE:?PGDATABASE is required}"
: "${PGUSER:?PGUSER is required}"

# Test-only model: this does NOT exercise a production assignment RPC or schema.
psql -X -v ON_ERROR_STOP=1 <<'SQL'
DROP SCHEMA IF EXISTS officials_concurrency_test CASCADE;
CREATE SCHEMA officials_concurrency_test;
CREATE TABLE officials_concurrency_test.assignments (
  tenant_id text NOT NULL,
  member_id text NOT NULL,
  competition_id text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  CHECK (ends_at > starts_at)
);
SQL

attempt_assignment() {
  local competition_id="$1"
  psql -X -q -v ON_ERROR_STOP=1 <<SQL
BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended('tenant-test:member-test', 0));
-- Keep the lock long enough for the competing transaction to queue behind it.
SELECT pg_sleep(0.75);
DO \$\$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM officials_concurrency_test.assignments a
    WHERE a.tenant_id = 'tenant-test'
      AND a.member_id = 'member-test'
      AND tstzrange(a.starts_at, a.ends_at, '[)')
          && tstzrange('2026-12-07 10:00:00+00'::timestamptz,
                       '2026-12-07 11:00:00+00'::timestamptz, '[)')
  ) THEN
    RAISE EXCEPTION 'overlapping assignment rejected';
  END IF;

  INSERT INTO officials_concurrency_test.assignments
    (tenant_id, member_id, competition_id, starts_at, ends_at)
  VALUES
    ('tenant-test', 'member-test', '$competition_id',
     '2026-12-07 10:00:00+00', '2026-12-07 11:00:00+00');
END
\$\$;
COMMIT;
SQL
}

log_a="$(mktemp)"
log_b="$(mktemp)"
trap 'rm -f "$log_a" "$log_b"' EXIT

attempt_assignment competition-a >"$log_a" 2>&1 &
pid_a=$!
attempt_assignment competition-b >"$log_b" 2>&1 &
pid_b=$!

successes=0
failures=0
if wait "$pid_a"; then successes=$((successes + 1)); else failures=$((failures + 1)); fi
if wait "$pid_b"; then successes=$((successes + 1)); else failures=$((failures + 1)); fi

if [[ "$successes" -ne 1 || "$failures" -ne 1 ]]; then
  echo "Expected exactly one concurrent assignment to succeed and one to be rejected."
  cat "$log_a" "$log_b"
  exit 1
fi

accepted="$(psql -X -qAt -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM officials_concurrency_test.assignments;")"
if [[ "$accepted" != "1" ]]; then
  echo "Expected exactly one persisted assignment; found $accepted."
  cat "$log_a" "$log_b"
  exit 1
fi

psql -X -v ON_ERROR_STOP=1 -c "DROP SCHEMA officials_concurrency_test CASCADE;" >/dev/null
echo "PASS: overlapping concurrent requests for one tenant/member produced exactly one accepted assignment."
