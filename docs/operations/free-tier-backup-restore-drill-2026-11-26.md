# Free-tier backup and restore drill — execution package

Date: 2026-11-26  
Project: `megbqtoihsuouiaxpifl` (PostgreSQL 17.11, eu-west-1)  
Plan: Supabase Free  
Status: runbook prepared; **no backup file or restore drill has been executed**

## Plan and cost constraints

Supabase documentation states that automatic daily database backups are included on Pro, Team, and Enterprise plans. Free projects should regularly export logical backups using the Supabase CLI and store them off-site. Restore-to-new-project/clone is a paid-plan feature and is not a zero-cost path. No Supabase branch or new project is to be created for this task.

References:
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
- https://supabase.com/docs/guides/local-development/restoring-downloaded-backup

## Step A — create an off-site logical backup (owner-run workstation)

Prerequisites: current Supabase CLI, Docker (used by CLI dump), a secure local disk, and the database connection string from the Supabase Dashboard. Never paste the connection string or password into chat or commit it.

```bash
set -euo pipefail
umask 077
mkdir -p "$HOME/metatya-backups/sports-os"
cd "$HOME/metatya-backups/sports-os"
export BACKUP_DIR="$PWD/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -m 700 "$BACKUP_DIR"

# Set this in the local shell only; do not echo it or save it in the repo.
: "${SUPABASE_DB_URL:?Set the database URL locally in this shell}"

supabase db dump --db-url "$SUPABASE_DB_URL" -f "$BACKUP_DIR/roles.sql" --role-only
supabase db dump --db-url "$SUPABASE_DB_URL" -f "$BACKUP_DIR/schema.sql"
supabase db dump --db-url "$SUPABASE_DB_URL" -f "$BACKUP_DIR/data.sql" --use-copy --data-only

test -s "$BACKUP_DIR/roles.sql"
test -s "$BACKUP_DIR/schema.sql"
test -s "$BACKUP_DIR/data.sql"
sha256sum "$BACKUP_DIR/"*.sql > "$BACKUP_DIR/SHA256SUMS"
chmod 600 "$BACKUP_DIR/"*.sql "$BACKUP_DIR/SHA256SUMS"
```

Store a second encrypted copy outside the project account. Do not put SQL dumps in GitHub or public storage. Storage bucket objects, Auth provider settings, Edge Functions, webhooks, and external integrations require separate export/configuration checks; database dumps do not contain Storage object files.

## Step B — restore to a disposable local environment

Use a fresh, isolated local Supabase/Postgres 17 environment with no Production network credentials. Do not restore over Production or any shared staging database.

1. Verify checksums: `sha256sum -c SHA256SUMS`.
2. Start a clean local Supabase stack with a CLI version compatible with the project, or a disposable Postgres 17 environment with required Supabase roles/extensions.
3. Restore in the documented order: roles, schema, then data. Use a single transaction and stop on first error where the target supports it.
4. Keep triggers/constraints behavior consistent with the chosen Supabase restore guide; do not disable triggers casually.
5. Capture restore logs without secrets or personal data.

Example for a fresh local Supabase database (adapt only after confirming local target is empty and compatible):

```bash
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
  --single-transaction --variable ON_ERROR_STOP=1 \
  --file "$BACKUP_DIR/roles.sql" \
  --file "$BACKUP_DIR/schema.sql" \
  --file "$BACKUP_DIR/data.sql"
```

If the local stack has already initialized conflicting schemas/roles, do not force the restore; recreate a clean disposable environment first and follow the Supabase restore guide for the installed CLI version.

## Step C — acceptance evidence

Record only counts/status, never personal values:
- restore process exits successfully;
- required schemas, tables, functions, triggers, indexes, policies and extensions exist;
- critical table row counts match the backup manifest (including tenant, membership, member, and history tables);
- RLS and FORCE RLS flags match the expected source snapshot;
- anon/authenticated grants match the approved ACL manifest;
- application migrations replay in order on the restored disposable DB;
- read-only application smoke tests and tenant-isolation tests pass;
- checksum verification passes;
- measured RPO/RTO and restore duration are recorded.

## Current blockers / ownership

- The assistant workspace has no backup-download, `pg_dump`, Docker, or local Postgres restore action and has no database connection URL. Therefore it cannot create or verify the actual backup artifact from this environment.
- The connected Supabase organization is on Free; automatic daily backups and paid clone-to-new-project are not available as a zero-cost assumption.
- Owner must run Step A locally and provide only the non-secret completion evidence (file names, sizes, SHA-256 status, timestamps). Never send passwords or connection strings.
- After a real dump exists, the local restore drill can be completed without touching Production.

No Production mutation or billable resource creation is part of this runbook.