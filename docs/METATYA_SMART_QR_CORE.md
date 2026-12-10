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

## First deliverable: platform QR

The first QR belongs to METATYA SPORTS OS itself. It is a platform entry/identity QR, not an athlete identity card. Its destination must be a stable, HTTPS-controlled METATYA SPORTS OS URL. The final public URL and branded artwork must be supplied/verified before a production QR image is issued; do not encode a temporary preview URL.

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

- [ ] Stable canonical METATYA SPORTS OS destination is confirmed.
- [ ] Platform QR artwork is generated from that destination and scanned successfully.
- [ ] Shared token issuance, resolution, verification, revocation and rotation are implemented server-side.
- [ ] Unit and integration tests cover expiry, tampering, revocation, unauthorized issuance, tenant isolation and sport namespace isolation.
- [ ] Public resolver reveals no private fields.
- [ ] No QR grants access to private data without normal authentication.
- [ ] Shooting, Football and Volleyball consume the same shared contract.
- [ ] Preview/browser scan test passes before any production release.

## Current implementation status

This commit establishes the canonical platform-level module contract and implementation boundary only. It does not claim that a live QR has been generated, that a resolver/API/database implementation exists, or that any production URL has been verified. No production database, secrets, deployment, or real athlete data is changed by this document.
