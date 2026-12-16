# Hall of Fame — implementation proposal

## Scope
- Public route: `/hall-of-fame`
- Admin route: `/admin/hall-of-fame`
- API: approved-only public read, manager-only create/update, manager-only private evidence upload.
- SQL source: `supabase/migrations/20261124190000_sports_hall_of_fame.sql`; the historical proposal remains at `supabase/proposals/hall_of_fame_schema_v1.sql` for traceability. CI migration replay does not apply this to the live Supabase project.

## Data contract
The requested champion fields are included: `id`, `tenant_id`, `athlete_name`, `display_title`, `discipline_name`, `image_url`, `biography`, `status`.
Additional fields support the requested workflows: `medal_type`, `achievement_date`, `document_url`, audit actor/timestamps.

## Security
- Public API returns only rows where `status = 'approved'` and `consent_status = 'approved'`; minors are included only when guardian consent is confirmed.
- Public response is allowlisted and never includes `tenant_id`, `document_url`, `created_by`, or `approved_by`.
- Manager mutations call `resolveTenant` and require `owner` or `admin` membership before using the server-only service-role client. The create workflow requires explicit consent confirmation and guardian confirmation for minors.
- Uploads are tenant-prefixed and limited to image/PDF MIME types and 8 MiB.
- The proposal revokes privileges from `PUBLIC`, `anon`, and `authenticated` and grants table access only to `service_role`; the browser never queries this table directly.
- Uploaded evidence remains in the existing `sports-honors` bucket. No bucket or Storage policy is created or modified by this change.

## Public tenant configuration
- Set `SPORTS_PUBLIC_TENANT_SLUG` to the approved public organization slug. The API resolves it against an active `sports_tenants` record server-side and then filters all champion rows by the resolved tenant ID. This is the same public tenant setting used by the public sports feed.

## Activation boundary
The migration is part of the code branch and must pass isolated replay. It has not been applied to the live database. Until live schema activation is separately approved and completed, the public page shows a data-unavailable/empty state. No live database, Storage configuration, or deployment was changed.
