# Sports Catalogue — Canonical Contract

## Purpose

The catalogue provides stable, application-wide identifiers for sports and their disciplines. It is shared by the single METATYA SPORTS OS application and is not tenant-owned. Tenant and organization membership continue to define data access; sport classification never creates a tenant, product, portal, repository, or deployment boundary.

## Current baseline

The canonical catalogue baseline includes the first reference sport for the Ilam provincial implementation and the two sports already represented by application modules:

| Code | Persian name | English name | Kind |
|---|---|---|---|
| `shooting` | تیراندازی | Shooting | sport |
| `football` | فوتبال | Football | sport |
| `volleyball` | والیبال | Volleyball | sport |

The `shooting` entry is the first reference sport for the Ilam shooting federation portal. It is a sport classification inside the shared Sports OS; it does not create a separate tenant, product, database, repository, or deployment. This baseline is additive and does not imply that the catalogue is a complete list of all sports supported by the provincial organization. Additional sports and disciplines require an approved catalogue change with stable codes and reviewed Persian/English labels.

## Data contract

- `sports_catalogue.id`: immutable UUID primary key.
- `code`: stable, unique, lowercase slug; API integrations should prefer this over display labels.
- `name_fa` / `name_en`: display labels, not identifiers.
- `kind`: `sport` or `discipline`.
- `parent_id`: null for a sport; required for a discipline.
- `status`: `active` or `retired`; retired entries remain referentially stable but are omitted from the active catalogue endpoint.
- `sports_catalogue_aliases`: normalized legacy labels mapped to canonical catalogue records. Aliases support later migration planning; they do not rewrite legacy records.

## API

Authenticated members of an active organization may read:

`GET /api/sports/catalogue`

The response contains active catalogue entries and display aliases. The route uses the shared authenticated tenant resolver. RLS independently restricts reads to authenticated users with an active membership in an active organization. The catalogue has no tenant-specific writes through this API.

The public portal uses `GET /api/public/sports-catalogue`, backed by the narrow `list_public_sports_catalogue()` security-definer RPC. This returns only active top-level sports (no aliases and no direct anonymous table grant). Once the additive catalogue migration is applied to the target database, the shooting entry is returned by both catalogue read paths according to their existing filters; the API code itself does not hard-code sport names.

## Backward compatibility and migration rule

Existing `sport_type` text columns remain unchanged in this phase. No records are backfilled, renamed, deleted, or rewritten. Future adoption must:

1. Inventory distinct legacy values in an approved isolated environment.
2. Normalize only for matching; preserve original source values.
3. Resolve exact aliases to canonical codes and send ambiguous/unmatched values to a review queue.
4. Add nullable foreign-key references first and dual-read/dual-write only after compatibility tests.
5. Retain legacy text until reconciliation, rollback, and owner approval gates pass.

No live database query or migration is authorized by this document. CI migration replay is isolated test evidence only.

## Security

Both catalogue tables have RLS enabled and forced. Authenticated read is permitted only when the caller has an active membership in an active sports organization. Anonymous/public website access is not granted through these tables; the public portal must use explicit publication RPCs and public-field allowlists.

## Core form/API adoption

- Member creation and event creation accept optional `sport_catalogue_id`; the server verifies that it references an active top-level sport and that any submitted display label matches the canonical Persian label.
- Public membership inquiries use `submit_sports_public_inquiry_with_catalogue(...)`; the original free-text RPC signature remains available for compatibility.
- Directory and honors creation accept the same optional canonical reference and server-side validation.
- The dashboard, public registration form, directory form, and honors form expose the shared catalogue picker. When a sport is not yet in the catalogue, the existing free-text field remains available.
- No existing `sport_type` values are rewritten and no legacy row is backfilled by this change.
- Sport-specific discipline selection and the broader provincial catalogue expansion remain separate follow-up work.

## Shooting catalogue change

Migration `20261218130000_add_shooting_to_sports_catalogue.sql` adds the stable code `shooting`, Persian display name `تیراندازی`, English display name `Shooting`, and reviewed aliases. It uses conflict-safe inserts and does not modify tenant, member, event, result, or other existing records. The migration must be applied through the approved database migration process before the new entry can appear in a live environment. A Git commit containing the migration is not evidence that the live database has been updated.
