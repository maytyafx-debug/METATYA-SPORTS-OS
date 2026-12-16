# METATYA SPORTS OS — Shared Sports Platform and Operations

**Status:** Architecture requirement; implementation is not implied.
**Scope:** Every sport and discipline delivered by METATYA SPORTS OS.
**Parent standard:** [METATYA Ecosystem Engineering & Governance Standard](https://github.com/maytyafx-debug/metatya-ai-core/blob/main/METATYA_ECOSYSTEM_STANDARD.md)

## 1. Ownership rule

METATYA SPORTS OS owns the reusable sports-domain platform used by every sport module. A sport module must not independently rebuild platform administration, settings, reporting, audit, backup, recovery, access control, notifications, or operational tooling.

METATYA remains the ecosystem parent and governs cross-core standards and reusable technical contracts. Where a technical implementation is genuinely common to Sports OS and sibling cores, it should be supplied through an approved METATYA-level library, service, or versioned contract. Sports OS retains its own domain data, sports workflows, administration experience, and operational policy configuration. This does not merge repositories, databases, tenants, or permissions.

## 2. Shared capabilities required for every sport

### 2.1 Administration and control plane
- Platform operations administration, separate from tenant administration.
- Organization, federation, association, club, academy, branch, team, facility, and season administration as applicable.
- Tenant-scoped admin users, invitations, role assignment, delegated administration, and account lifecycle.
- Centralized management of sport modules, module versions, enabled features, and compatibility.
- Administrative action approval for sensitive operations where policy requires it.
- Safe support access: explicit, time-limited, purpose-bound, and fully audited.

### 2.2 Settings and configuration
- Central settings service with tenant, organization, branch, competition, and module scopes where applicable.
- Explicit configuration precedence and validation; no hidden hard-coded sport assumptions.
- Versioned settings, change history, effective dates, rollback, and authorized import/export.
- Feature flags and controlled rollout with audit evidence.
- Sport-specific values are configured by the sport module; shared settings infrastructure remains in Sports OS.

### 2.3 Identity, roles, permissions, and safeguarding
- Shared identity integration, session handling, role and permission management.
- Tenant-, organization-, team-, event-, and record-scoped authorization.
- Server-side enforcement and database-level tenant isolation.
- Least privilege, deny by default, separation of duties, and privileged-action audit.
- Guardian-aware consent and age-sensitive access controls for minors.
- Sensitive health, identity, and assessment data separated from ordinary sport records.

### 2.4 Reporting and data services
- Standard report engine, filters, saved views, scheduled reports, and export jobs.
- Common report catalogue for organizations, memberships, participation, attendance, events, finances where enabled, and operational activity.
- Sport modules provide typed metrics and domain-specific report definitions through versioned contracts.
- Every report must enforce the caller's tenant and record permissions; exports are logged and scoped.
- Show data source, reporting period, generation time, definitions, and completeness limitations.

### 2.5 Backup, restore, and continuity
- Central backup orchestration and policy management for Sports OS data, files, configuration, and audit records.
- Encrypted, access-restricted, isolated backups with retention and integrity verification.
- Recovery points, restore runbooks, and documented recovery objectives appropriate to data criticality.
- Point-in-time and selective recovery where supported, including controlled tenant/organization-level recovery workflows.
- Restore drills in an isolated environment; verify referential integrity, tenant boundaries, file links, and audit continuity.
- Backup status, failures, age of last successful backup, and restore-test evidence visible to authorized operators.
- A backup is not considered verified merely because a job reports success; restore testing is required.

### 2.6 Audit, monitoring, and operational reliability
- Append-only audit trail for administrative, security-sensitive, financial, result-approval, export, and configuration changes.
- Standard event schema: actor, action, target, tenant, timestamp, outcome, reason/correlation ID; avoid unnecessary sensitive payloads.
- Health checks, structured logs, metrics, traces, alerting, incident records, and service status.
- Error handling, retry policies, idempotency, job queues, and dead-letter handling where needed.
- Capacity, performance, availability, and cost monitoring.

### 2.7 Shared technical services
- File/document storage, upload validation, malware scanning, access control, retention, and safe download links.
- Notification templates, preferences, delivery adapters, retry, and delivery history.
- Search and indexing with tenant-aware authorization.
- API gateway/adapters, webhooks, integration registry, secret references, rate limits, and versioned contracts.
- Data import/export, validation, deduplication, migration tooling, and reconciliation.
- Schema migration governance, compatibility checks, release controls, and rollback plans.
- Security controls for secrets, dependency review, vulnerability handling, abuse/spam protection, and incident response.

## 3. Sport-module boundary

Each sport module owns only the concepts and rules that genuinely differ by sport, such as:
- sport-specific competition formats, eligibility, scoring, ranking, and tie-break rules;
- discipline-specific participant roles and match/event sheets;
- sport-specific assessment metrics and training methodology;
- specialized forms, validations, and official result payloads.

A module integrates with shared platform services through documented, versioned interfaces. It must not create a parallel admin system, report engine, backup pipeline, permission framework, or audit system.

## 4. Configuration and data isolation

- Every tenant-owned record and background operation must preserve verified tenant scope.
- Sport module data must be namespaced and versioned.
- Shared services may process data only for an authorized purpose and minimum required scope.
- Cross-sport analytics must use approved aggregate or explicitly authorized data; no implicit access to another organization's private records.
- Data for minors and sensitive assessments requires enhanced access, consent, retention, and export controls.

## 5. Reuse and delivery rule

- Build each shared capability once inside the single Sports OS application and expose it to all sport modules through stable internal contracts.
- A sport or discipline is a domain module/classification, never a separate Sports OS product, deployment, database project, or default tenant boundary.
- Tenant/organization scoping may isolate legitimate organizations inside this one product; it must not create one system per sport.
- If the same technical primitive is also needed by Business OS, assess extraction to METATYA's shared foundation rather than copying implementation.
- Do not create abstractions without real use cases; preserve clear ownership and independent data boundaries.
- Every capability must have a status: proposed, designed, implemented, verified, release-ready, or operational.
- Requirements in this document are not evidence of implementation. Code, tests, backup/restore drills, and runtime evidence must be recorded separately.

## 6. Required acceptance gates

Before a shared capability is marked verified:
- tenant and role isolation tests pass;
- positive and negative authorization tests pass;
- audit events are complete without leaking secrets or unnecessary personal data;
- backup and restore tests pass for recovery-related changes;
- reports and exports enforce scope and disclose provenance/completeness;
- lint, typecheck, build, relevant unit/integration/contract tests, and CI pass;
- operational documentation and rollback/recovery procedures exist.


## 7. One product, two connected portals

Sports OS is one application and one governed product delivered through two connected portals. They are distinct user experiences within the same application, data platform, authorization model, release lifecycle, and operational governance; they are not separate products or deployments:

### 7.1 Internal management portal (same application)
- Authenticated access for authorized federation, association, club, and operational users.
- Tenant-scoped organization, people, events, results, finance, documents, communications, reports, and configuration workflows.
- Server-side role checks and database-level tenant isolation remain mandatory.
- Administrative approval is required before information is released to the public portal.

### 7.2 Public information and services portal (same application)
- Public access for athletes, families, coaches, and the community without requiring an administrative account.
- Official announcements, approved events and calendars, approved results, verified honors, organization and facility information, and public contact channels.
- Public membership and service requests enter a review workflow; submission never creates an active membership or competition registration.
- Payment workflows may be enabled only after an approved payment-provider integration, reconciliation process, and receipt lifecycle are implemented.
- Sport-specific public pages and service forms must be configured by the relevant sport module rather than assuming identical workflows across all sports.

### 7.3 Publication and privacy contract
- Public endpoints expose only explicitly approved fields and records; private operational tables must not be queried directly by anonymous clients.
- Draft, pending, rejected, withdrawn, or unreviewed records are never publicly visible.
- Publication and withdrawal actions are attributable to an authorized reviewer and recorded in the audit trail.
- Personal contact details, identity documents, financial records, health data, and private athlete profiles are never included in public responses.
- Public display of an athlete's name, image, or identifiable result requires a recorded permission appropriate to the person's age and applicable policy.
- Requests from minors require guardian-aware consent and review. A public request is an inquiry only and does not establish membership.
- Public forms require server-side validation, abuse controls, explicit purpose-bound consent, and a retention policy.

### 7.4 Delivery status and acceptance
- /portal is the public portal entry point; / remains the authenticated management experience.
- The initial public inquiry workflow is implemented in application code with a dedicated migration. It is not operational until that migration is reviewed and applied through the approved database change process.
- Public news, calendar, results, athlete honors, online payments, and personal self-service must not be marked operational until their publication, authorization, and workflow contracts are implemented and tested.
- Both portals must pass responsive UI, accessibility, tenant-isolation, authorization, privacy, abuse-control, lint, typecheck, build, and integration-test gates.


#### Public inquiry configuration
- The public inquiry endpoint resolves its destination tenant using the server-only environment variable SPORTS_PUBLIC_TENANT_SLUG.
- The configured slug must identify one active row in sports_tenants; do not hard-code a tenant UUID in public client code.
- The inquiry migration creates a tenant-scoped review queue. Only active owner/admin memberships may read or update that tenant's inquiries.
- The migration must be applied through the approved database process before the form can accept live requests. No live database change is implied by this code commit.
- Review status "approved" means the inquiry passed its initial review only; it does not create an athlete membership, payment, or event registration.


### 7.5 Approved public event and result publication
- sports_events and sports_results receive explicit is_public, published_at, and published_by fields; new records remain private by default.
- Only active owner/admin users can change publication state through the tenant-scoped management API.
- The public feed is exposed through get_public_sports_feed using SPORTS_PUBLIC_TENANT_SLUG and returns approved event/result fields only.
- Public result output deliberately excludes member identifiers, names, contact details, and private notes. A result appears only when both it and its parent event are approved for publication.
- /publication is the management workspace for approval and withdrawal; /portal renders the approved feed and does not fabricate empty statistics or unapproved content.
- The publication migration remains unapplied to any live database. The workflow is not operational until the migration and server-side tenant configuration are completed and integration-tested.
- News/announcements, athlete honors, payments, renewals, clubs/coaches/facilities directories, and athlete self-service remain separate pending workflows.


### 7.6 Unified public announcements and calendar
- The public portal now uses one public feed endpoint for approved events, results, and announcements.
- Announcement records are tenant-scoped, private by default, time-window aware, and managed by authorized tenant owners/admins through the management API.
- The public announcement RPC returns only approved fields and excludes full internal body text, reviewer identity, and private metadata.
- /announcements is the management workspace; /portal displays published announcements alongside approved event calendar entries and results.
- The public feed route is explicitly exempted from interactive-session middleware while all management routes remain protected.
- This feature remains pending database migration application, server-side tenant configuration, and integration verification; code commits do not imply production availability.


### 7.7 Public clubs and facilities directory
- A tenant-scoped directory supports club and sports-facility entries with explicitly public contact fields only.
- Directory entries are private drafts by default and can be published or withdrawn by an authorized owner/admin.
- The public RPC exposes only approved directory fields and excludes creator/reviewer identity and internal metadata.
- /directory is the management workspace; the public portal displays only approved entries from the unified feed.
- Personal coach profiles and athlete-specific information are not included in this directory without a separate consent-aware workflow.
- Directory migration is not applied to the live database; availability depends on approved migration rollout and tenant configuration.

### 7.8 Athlete account and membership self-service

- Athlete accounts are linked to an existing tenant member record only by an authorized tenant owner/admin.
- Linking requires an active `member` account and a member record from the same tenant; each account and member record can participate in only one link per tenant.
- The athlete self-service page exposes only the linked member's approved basic profile fields and their own renewal-request history.
- Renewal requests are tenant-scoped, authenticated, rate-independent at the database uniqueness layer, and limited to one open request per member.
- Renewal requests remain pending until reviewed by an authorized owner/admin. Approval of a request does not itself change membership status, issue a credential, or record a payment.
- Account linking and renewal request access are protected by server-side tenant checks and row-level security. Account IDs are visible only to authorized managers in the linking workflow.
- Guardian-managed access for minors, identity verification, membership expiry dates, automated renewal, and payment collection are not included in this delivery.
- Delivery status: code and migration files committed to the development branch; CI validation pending; migrations are not applied to a live database.
