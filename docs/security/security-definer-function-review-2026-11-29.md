# SECURITY DEFINER function review — 2026-11-29

**Scope:** read-only catalog inspection of the connected Supabase production database. Function bodies, owners, per-function search_path, effective EXECUTE privileges, related table RLS/SELECT grants, and schema CREATE/USAGE privileges were inspected. No function, grant, policy, schema, or data was changed.

## Executive result

- 21 SECURITY DEFINER functions were found in `public` and `private`.
- All 21 are owned by `postgres`.
- All 21 have a function-level `search_path` setting; reviewed definitions use fixed schema-qualified paths (mostly `pg_catalog, public`, with selected internal functions also including `private`).
- `anon` and `authenticated` do not have CREATE on `public` or `private`; `service_role` also has no CREATE on either schema. This reduces object-shadowing risk from API roles.
- The `private` schema currently grants USAGE to `anon` and `authenticated`. The live PostgREST exposed-schema setting could not be read from database settings (returned NULL), so direct RPC reachability of private-schema functions is not established by this audit.
- No live changes were made.

## Function-by-function disposition

| Function | Effective EXECUTE | Review disposition |
|---|---|---|
| `private.audit_public_facility_inquiry_decision()` | postgres only | Trigger-only; no API-role execute grant observed. |
| `private.audit_sports_facility_block()` | postgres only | Trigger-only; no API-role execute grant observed. |
| `private.can_read_public_sports_honor(uuid)` | anon, authenticated | Consent/publication gate helper; definition checks active tenant, public flag, consent when recipient is displayed, and guardian consent for minors. Keep only if required by storage/RLS policy and schema exposure is controlled. |
| `private.can_read_public_sports_honor_image(text)` | anon, authenticated | Image gate helper; checks active tenant, public/approved status and guardian consent. Keep only if required by storage policy; confirm private schema is not unintentionally exposed. |
| `private.is_active_sports_tenant(uuid)` | anon, authenticated | Boolean tenant-status helper; no sensitive columns returned. Public execution is likely unnecessary unless a documented public client contract uses it. |
| `private.prevent_tenant_hierarchy_cycle()` | postgres only | Trigger-only; fixed pg_catalog search path and transaction advisory lock. |
| `public.audit_sports_facility_booking_change()` | postgres, service_role | Trigger function. service_role EXECUTE is not needed for ordinary trigger firing; candidate for least-privilege cleanup after confirming no direct invocation contract. |
| `public.get_public_sports_announcements(text)` | anon, authenticated, service_role | Public read RPC; tenant active/public/time-window filters and 50-row limit observed. service_role grant appears redundant. |
| `public.get_public_sports_directory(text)` | anon, authenticated, service_role | Public read RPC; tenant active/public filter and 100-row limit observed. service_role grant appears redundant. |
| `public.get_public_sports_facility_availability(uuid,timestamptz,timestamptz)` | anon, authenticated, service_role | Public read RPC; joins facility/tenant and only returns approved booking intervals and active blocks for public bookable facilities. **Needs bounds validation and a result/window cap**; currently no explicit rejection of NULL/reversed/overly broad ranges and no row limit. service_role grant appears redundant. |
| `public.get_public_sports_feed(text)` | anon, authenticated, service_role | Public read RPC; tenant active and public event/result filters, 100-row limit. service_role grant appears redundant. |
| `public.get_public_sports_honors(text)` | anon, authenticated, service_role | Public read RPC; active tenant, public flag, recipient consent and guardian-consent checks; 100-row limit. service_role grant appears redundant. |
| `public.list_public_sports_catalogue()` | anon, authenticated, service_role | Public active-sport catalogue read; no private data identified. service_role grant appears redundant. |
| `public.list_public_sports_facilities(text)` | anon, authenticated, service_role | Public active/public facility read. service_role grant appears redundant. |
| `public.prevent_sports_facility_block_overlap()` | postgres, service_role | Trigger function. service_role EXECUTE is not needed for ordinary trigger firing; candidate for least-privilege cleanup after confirming no direct invocation contract. |
| `public.prevent_sports_facility_booking_overlap()` | postgres, service_role | Trigger function. Validates facility state, overlaps, timezone and hours. service_role EXECUTE is not needed for ordinary trigger firing; candidate for least-privilege cleanup after confirming no direct invocation contract. |
| `public.rls_auto_enable()` | postgres, service_role | Event-trigger function. service_role EXECUTE is unnecessary for event-trigger firing; keep direct execution restricted to owner. |
| `public.set_sports_facility_weekly_hours(uuid,jsonb)` | authenticated, service_role | Management RPC; checks active owner/admin/staff membership in the facility tenant, validates seven distinct weekdays and replaces the schedule. service_role grant appears redundant; retain authenticated contract. |
| `public.submit_public_sports_facility_inquiry(...)` | anon, authenticated, service_role | Public intake RPC; validates explicit privacy consent, input lengths, future interval (max 8h), bookable facility, capacity and a 3-per-24h contact fingerprint limit. It stores contact phone/email and applicant details in the inquiry table. service_role grant appears redundant. |
| `public.submit_sports_public_inquiry(...)` | anon, authenticated, service_role | Public intake RPC; validates contact consent and requires guardian name/phone/consent when applicant is a minor; rejects unexpected guardian data for adults; 3-per-24h fingerprint limit. Stores contact and guardian phone values. service_role grant appears redundant. |
| `public.submit_sports_public_inquiry_with_catalogue(...)` | anon, authenticated, service_role | Wrapper validates active catalogue sport, delegates to the intake RPC and links the catalogue ID. service_role grant appears redundant. |

## Concrete findings and severity

### F-1 — Public facility availability RPC has no time-window guard
**Severity: Medium (availability/resource-exhaustion and over-broad enumeration risk).**

The public SECURITY DEFINER function accepts caller-provided start/end timestamps and scans approved bookings and active blocks for the supplied facility. It has no explicit range ordering, maximum window, or output cap. The selected fields are scheduling intervals, not contact details, but an arbitrarily broad query can increase work and enumerate a facility's schedule.

**Recommended correction:** require non-null timestamps, `p_ends_at > p_starts_at`, a documented maximum window (product owner decision; e.g. 30 or 90 days), and a bounded result count or pagination contract. Add negative SQL assertions for NULL, reversed, zero-length, and over-limit windows. Do not pick a maximum silently.

### F-2 — Public intake fingerprints use unkeyed MD5 over phone values
**Severity: Medium (privacy / pseudonymization weakness).**

Both public intake paths derive deterministic fingerprints using MD5 and phone values. The fingerprint supports rate limiting, but an unkeyed hash of a phone number is susceptible to dictionary enumeration if the fingerprint column is exposed in a data leak.

**Recommended correction:** use a keyed HMAC with a secret held outside SQL source control and outside client bundles, or move rate limiting to a trusted server-side service. Plan secret rotation and migration of existing fingerprints; do not change the live function until the key lifecycle and replay tests are ready.

### F-3 — Redundant EXECUTE grants to service_role
**Severity: Low (least-privilege hardening).**

Service role has EXECUTE on public read/intake RPCs, the weekly-hours management RPC, and several trigger functions. Service role already has broad database privileges, so this is not by itself proof of a reachable exploit. Still, the grants are unnecessary for normal PostgREST public/management calls and trigger execution.

**Recommended correction:** remove only after confirming there is no server-side caller contract that depends on these grants. Keep intended anon/authenticated grants for public read/intake and authenticated management functions. Trigger functions should remain owner-only.

### F-4 — Private schema USAGE is granted to anon/authenticated
**Severity: Needs configuration confirmation.**

The live schema grants USAGE on `private` to anon and authenticated. The checked private helpers have some anon/authenticated EXECUTE grants. The database setting used to inspect PostgREST exposed schemas returned NULL, so this audit cannot establish whether `private` is exposed over the API.

**Recommended correction:** verify the Supabase API exposed-schema configuration in the dashboard/configuration source. If `private` is not intentionally exposed, revoke schema USAGE from API roles and re-grant only the exact required privileges through a reviewed migration. First inspect RLS/storage policy dependencies and any API consumer contracts; do not revoke blindly.

## Positive controls observed

- Every reviewed SECURITY DEFINER function has a fixed function-level search_path.
- API roles cannot CREATE objects in `public` or `private`.
- Public announcement/feed/directory/honor/catalogue/facility RPCs explicitly filter active tenants and public rows; list limits are present except the facility availability RPC.
- Public honor access checks recipient consent when a recipient is displayed and guardian consent for minor subjects.
- Public intake functions require consent and enforce field-length / minor-guardian validation.
- Public inquiry tables have RLS enabled; anonymous direct SELECT is denied. The facility inquiry table also has FORCE RLS. Authenticated managers can read tenant-scoped inquiry rows; service_role can read them.

## Release gates

1. Verify PostgREST exposed schemas from Supabase project configuration.
2. Decide the facility availability maximum window and pagination contract.
3. Design keyed rate-limit fingerprints and rotation/backfill.
4. Add PostgreSQL 17 assertions for all four findings.
5. Review and stage a separate least-privilege ACL migration.
6. Replay on isolated PostgreSQL 17 and run all security tests before any production write.

**Status:** findings documented; no production function/grant/schema/data change has been made.


## F-3 operational log spot-check — 2026-11-29

A read-only review of the Supabase unified logs was performed using the default recent 24-hour window.

- The log stream contained 22 Edge log entries in total for that window.
- Filtering those entries for Data API RPC paths under `/rest/v1/rpc/` returned **zero matching rows**.
- The visible Edge traffic included successful Storage operations and a `POST /rest/v1/data_bank` request authenticated as `service_role`. These are not calls to any of the F-3 functions.
- PostgreSQL log rows available in the same window were dominated by management/API-originated SQL; they did not provide a reliable inventory of direct PostgREST function callers.

**Interpretation:** this bounded log sample did not reveal a service-role caller for the F-3 functions, but it does not prove that no such caller exists. The log window is short, the Edge sample is small, and external scheduled jobs or low-frequency integrations may not have run during it. Service-role use elsewhere in the project is confirmed, so the role must not be treated as unused globally.

**Disposition:** keep F-3 remediation blocked pending a complete external-consumer inventory or an agreed deprecation window with monitoring. Do not revoke service_role EXECUTE grants based on this spot-check. No SQL, ACL, schema, or data changes were made.
