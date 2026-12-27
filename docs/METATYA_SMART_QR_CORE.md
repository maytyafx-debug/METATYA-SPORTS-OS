# METATYA SMART QR — Core Module v1

## Purpose

METATYA SMART QR is a platform-level capability of METATYA SPORTS OS. It is created once in the shared core and consumed by sport-specific modules. It is not owned by Shooting, Football, Volleyball, or any other sport.

## Product hierarchy

```text
METATYA SPORTS OS
└── METATYA SMART QR (platform core)
    ├── Platform QR (METATYA SPORTS OS identity / entry point)
    ├── Sport module QR namespaces
    │   ├── Shooting
    │   ├── Football
    │   ├── Volleyball
    │   └── Future sports
    └── Shared QR services
        ├── Token issuance
        ├── QR rendering
        ├── Scan / resolve
        ├── Verification and status
        ├── Revocation / rotation
        ├── Audit events
        └── Tenant and role authorization
```

## Canonical free host and route convention

The selected canonical platform host is:

- `https://mtx-sportsos-7q4m9v.netlify.app`

This is an existing claimed Netlify project on the connected account. Netlify's project/deploy records report its production deploy as `ready`, with HTTPS enabled. This choice reuses existing free hosting; it does not create a new site, purchase a domain, rename a project, or require DNS changes.

Canonical route convention (reserved design; routes must not be represented as operational until implemented and tested):

- Platform entry: `/`
- Platform QR landing/management: `/qr`
- QR resolver: `/qr/{token}`
- Sport entry namespaces: `/shooting`, `/football`, `/volleyball`
- Future sport namespace: `/sports/{sport-slug}`

The existing sport-specific sites remain separate deployment environments:
- Shooting staging: `https://mtx-sportsos-staging.netlify.app`
- Ilam public site: `https://ilam-sport.netlify.app`

These are not substituted for the platform's canonical QR host. Do not encode a branch-preview URL, deploy-preview URL, or temporary preview hostname into a production QR.

## First deliverable: platform QR

The first QR belongs to METATYA SPORTS OS itself. It is a platform entry/identity QR, not an athlete identity card. Its destination is the canonical HTTPS host above. The branded QR artwork must be generated and scanned successfully before it is called operational or distributed.

## Shared contract

Every QR record is scoped to:
- platform identifier;
- tenant identifier, where applicable;
- sport/module namespace, where applicable;
- subject type and opaque subject identifier, where applicable;
- purpose, status, creation and expiry metadata.

The QR payload must contain only an opaque, high-entropy, non-sequential reference or a signed, expiring resolver token. Never encode names, phone numbers, birth dates, addresses, medical details, guardian details, passwords, access tokens, or private athlete records in the QR itself.

## Resolution and authorization

1. Scan opens a public resolver endpoint over HTTPS.
2. Resolver validates token integrity, purpose, expiry, revocation and namespace.
3. Public responses expose only fields explicitly approved for public display.
4. Private record access requires normal authentication and authorization; possession of a QR is not authorization.
5. Cross-tenant and cross-sport resolution must fail closed.
6. Revocation and rotation invalidate old references without deleting the underlying sports record.
7. Every privileged issuance, status change, rotation and revocation is auditable.

## Shared API responsibilities

- issue: authorized server-side issuance only;
- resolve: safe public metadata only;
- verify: status and authenticity without disclosing private data;
- revoke: authorized, audited invalidation;
- rotate: issue replacement and invalidate the prior token;
- render: generate QR artwork from the canonical resolver URL.

Exact route names and database schema must follow the repository's existing Next.js and Supabase conventions after those conventions are inspected. Do not introduce Prisma or a parallel identity system.

## Sport-module integration

Each sport consumes the shared service with its own namespace and tenant boundary. A sport module must not create a competing QR generator, token format, verification endpoint, or identity store.

Initial consumers, in order:
1. METATYA SPORTS OS platform QR (this deliverable);
2. Ilam Shooting;
3. Football;
4. Volleyball;
5. other sports through the same integration contract.

## Privacy and safeguarding

- QR codes are identifiers, not bearer credentials.
- Public athlete display is opt-in and field-allowlisted.
- For minors, do not expose personal identity or contact details; guardian/consent and age-appropriate publication rules remain mandatory.
- No public directory lookup may reveal whether a private person has an account.
- Rate-limit resolution and verification endpoints; avoid enumerable identifiers.
- Store audit metadata only; do not log raw secrets or full QR tokens.

## Acceptance criteria

- [x] Canonical free HTTPS host selected from an existing Netlify project and production deploy record checked as ready.
- [ ] Platform QR artwork is generated from that destination and scanned successfully.
- [ ] Shared token issuance, resolution, verification, revocation and rotation are implemented server-side.
- [ ] Unit and integration tests cover expiry, tampering, revocation, unauthorized issuance, tenant isolation and sport namespace isolation.
- [ ] Public resolver reveals no private fields.
- [ ] No QR grants access to private data without normal authentication.
- [ ] Shooting, Football and Volleyball consume the same shared contract.
- [ ] Preview/browser scan test passes before any production release.

## Current implementation status

The canonical free Netlify host is selected and its production deploy record reports `ready`. The selected host's public page and the QR-specific routes have not yet been independently browser-verified in this task. This commit still documents the platform-level module contract and canonical address only. It does not claim that a live QR has been generated, that a resolver/API/database implementation exists, or that the reserved routes are operational. No production database, secrets, deployment, or real athlete data is changed by this document.
