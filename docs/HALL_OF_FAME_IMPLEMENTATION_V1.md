# Hall of Fame — implementation proposal

## Scope
- Public route: `/hall-of-fame`
- Admin route: `/admin/hall-of-fame`
- API: approved-only public read, manager-only create/update, manager-only private evidence upload.
- SQL: `supabase/proposals/hall_of_fame_schema_v1.sql` is design-only and has not been applied.

## Data contract
The requested champion fields are included: `id`, `tenant_id`, `athlete_name`, `display_title`, `discipline_name`, `image_url`, `biography`, `status`.
Additional fields support the requested workflows: `medal_type`, `achievement_date`, `document_url`, audit actor/timestamps.

## Security
- Public API returns only rows where `status = 'approved'`.
- Public response is allowlisted and never includes `tenant_id`, `document_url`, `created_by`, or `approved_by`.
- Manager mutations call `resolveTenant` and require `owner` or `admin` membership before using the server-only service-role client.
- Uploads are tenant-prefixed and limited to image/PDF MIME types and 8 MiB.
- The proposal revokes privileges from `PUBLIC`, `anon`, and `authenticated` and grants table access only to `service_role`; the browser never queries this table directly.
- Uploaded evidence remains in the existing `sports-honors` bucket. No bucket or Storage policy is created or modified by this change.

## Public tenant configuration
- Set the server-only environment variable `SPORTS_PUBLIC_TENANT_ID` to the UUID of the organization whose approved champions belong on this public site. The public API refuses to return cross-tenant data when this value is absent or invalid.

## Activation boundary
The SQL file is not a migration and is not applied. Until the schema is separately approved and installed, the public page shows a data-unavailable/empty state and the admin API reports that the data structure is not active. No live database, Storage configuration, or deployment was changed.
