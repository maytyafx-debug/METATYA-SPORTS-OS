# Sports Catalogue — Canonical Contract

## Purpose

The catalogue provides stable, application-wide identifiers for sports and their disciplines. It is shared by the single METATYA SPORTS OS application and is not tenant-owned. Tenant and organization membership continue to define data access; sport classification never creates a tenant, product, portal, repository, or deployment boundary.

## Current baseline

The initial catalogue contains only the two sports already represented by implemented modules:

| Code | Persian name | English name | Kind |
|---|---|---|---|
| `football` | فوتبال | Football | sport |
| `volleyball` | والیبال | Volleyball | sport |

This is intentionally a minimal seed, not a claim that the provincial sports organization supports only these sports. Additional sports and disciplines require an approved catalogue change with stable codes and reviewed Persian/English labels.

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
