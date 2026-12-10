# METATYA SPORTS OS — Central Core Foundation

This foundation is implemented inside the existing unified METATYA-SPORTS-OS application, consistent with ADR-001. It is not a separate tenant, database, deployment, or independent sports product.

## Route
- `/core` — central core overview UI.

## Architecture domains represented
Identity & Access; Organization & Governance; Sports Domain; Events & Competition; Workflow; Public Portal; Analytics; Security & Audit; Notifications & API; Files & Documents; Subscription Services; Core Settings.

## Scope and status
- UI foundation only.
- No live database schema, records, RLS policies, credentials, or production settings changed.
- Cards describe architecture domains and do not assert that every underlying capability is operational.
- Existing sport routes are linked as in-app domains.
