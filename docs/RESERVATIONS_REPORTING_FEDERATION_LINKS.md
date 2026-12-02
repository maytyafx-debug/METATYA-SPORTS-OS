# Reservations, Reporting & Federation Links — Product Contract

Status: approved product scope; implementation pending.
Product boundary: these capabilities belong to the single METATYA-SPORTS-OS application and its existing internal/public portals. They are not separate products, repositories, deployments, or sport-specific tenants.

## 1. Facility reservations

### Purpose
Provide a shared facility and venue reservation workflow for authorized organizations, staff, teams, and eligible public applicants.

### Core capabilities
- Facility register: facility name, type, organization scope, address/location description, capacity, amenities, accessibility notes, operating hours, status, and responsible manager.
- Availability calendar: configurable opening hours, blocked periods, maintenance closures, existing confirmed bookings, and configurable reservation slots.
- Reservation request: applicant/contact details with data minimization, requested facility, date/time range, purpose, expected attendance, and optional notes.
- Workflow: submitted, under review, approved, rejected, cancelled, completed, and no-show states; state transitions must be permission-checked and audited.
- Conflict prevention: server-side overlap checks must run atomically at approval/confirmation time. Client-side calendar checks are informational only.
- Management: authorized staff can review, approve, reject with a reason, reschedule, cancel, and record completion.
- Notifications: in-app/email/SMS integrations are future adapters and must not be represented as active until configured and tested.
- Public portal: show only facilities and availability explicitly published for public viewing. Public users may submit a request; submission does not itself confirm a booking.
- Payments: no payment collection, fee settlement, or payment status is implied by this scope. Any future payment workflow requires a separate approved specification and verified payment provider.

### Security and data rules
- Every facility and reservation record is scoped to its owning organization and authorized operational boundary.
- Public endpoints expose only explicitly published facility details and safe availability summaries; never expose applicant contact details or internal notes.
- Enforce role-based permissions on the server and database, not only in UI controls.
- Keep an audit trail for approvals, rejections, schedule changes, cancellations, and administrative overrides.
- Prevent double booking with a database-backed transactional constraint/locking strategy; test concurrent approval attempts.
- Define retention and deletion rules for applicant data before production.

## 2. Reporting and analytics

### Initial report catalogue
- Organization and membership summaries.
- Athlete, coach, and referee counts, subject to role and privacy permissions.
- Events, competitions, participation, and published results.
- Facility utilization, reservation volume, cancellations, and occupancy summaries.
- Sport/module performance summaries and time-based trends.
- Operational activity and approval workload summaries where authorized.

### Filters and outputs
- Date range, organization scope, sport/discipline, event, facility, reservation status, and other authorized dimensions.
- Summary cards, tables, and time-series views.
- CSV export initially; PDF/XLSX may be added after format and dependency review.
- Every report must show its selected period, applied filters, generation time, and scope.
- Reports must be reproducible from authorized source records and must not silently mix organizations.

### Security and quality
- Apply the same tenant resolver, authorization rules, and data minimization as source APIs.
- Do not expose phone numbers, birth dates, private contact information, guardian details, or private notes in general reports.
- Minor-related reporting must use aggregate or appropriately authorized views; avoid public identification.
- Export actions require explicit permission and should be audit logged.
- Validate totals against source records and add tests for cross-tenant leakage, empty ranges, time boundaries, and export authorization.
- Reporting is read-only; it must not mutate operational records.

## 3. Global federation and official website directory

### Purpose
Create a maintained directory of official international sports bodies, federations, and authoritative global resources.

### Initial behavior
- Add a dedicated directory section in the internal portal and, where approved, selected entries in the public portal.
- Each entry supports: display name, organization type, sport/discipline association, country/region, description, official website URL, optional contact/reference metadata, verification status, and last-verified date.
- The official website URL field must remain empty/null until an authoritative URL is reviewed and approved. Do not insert guessed, placeholder, or invented domains.
- Empty URL entries must render as plain text / “link not yet registered”, never as broken clickable links.
- Support future categories such as international federation, continental federation, national federation, Olympic/recognized body, and official results/resource portal.
- External links must be validated, use HTTPS where available, and be opened safely. Track who verified or changed a link.
- No API synchronization, scraping, account linking, or data exchange with external federations is included in this initial scope. Those require separate approval, documented terms, and security review.

## 4. Shared architecture requirements
- One shared data model and service layer inside METATYA-SPORTS-OS.
- Organization scoping is an authorization boundary; sport/discipline is a catalogue reference, never a tenant.
- Internal management and public portal are separate experiences over shared contracts and permission-aware APIs.
- Reuse the canonical sports catalogue where sport/discipline classification is needed.
- Preserve existing records and compatibility; use additive migrations and nullable references where appropriate.
- Do not execute SQL against the live Supabase project as part of this design work.

## 5. Delivery gates
1. Domain model and role/permission matrix review.
2. Additive migration design and isolated PostgreSQL/Supabase-compatible replay.
3. API validation, tenant isolation, privacy and audit tests.
4. UI workflows in the internal portal; public views only for explicitly published records.
5. CI checks and production build.
6. Separate explicit approval before any live database migration, Netlify configuration change, or deployment.

A feature is not complete merely because it appears in documentation or navigation. Completion requires implementation, automated tests, CI evidence, and an explicitly recorded operational verification.


## Implementation evidence update — 2026-11-23
- Existing facility inventory, authenticated reservation request/review APIs and internal page are present in the branch; the additive booking/report migration passed the branch CI and isolated replay before this follow-up.
- Reporting API/page are present; this follow-up validates real calendar dates and applies the selected date range to member/result creation dates and event/booking dates. Facility inventory remains a current snapshot count.
- Follow-up migration adds a shared internal federation directory with nullable official website URLs and append-only booking decision history.
- Federation management is internal-only; only owners/admins can add or edit references. URLs must be genuine HTTPS addresses; changing a URL resets verification. No seed URLs or placeholder links are inserted.
- No external API synchronization, scraping, anonymous directory publication, or live integration is enabled.
- Public/anonymous facility booking intake, public facility availability publication, opening-hours/maintenance calendar, richer report dimensions and full end-to-end booking tests remain pending.
- No live Supabase execution or Netlify deployment is authorized by these changes.
