# METATYA Talent Marketplace — Advanced Product Architecture

**Status:** Design and code scaffolding only. No live database changes.
**Branch:** `feat/talent-marketplace-foundation`
**Schema:** `supabase/proposals/sports_marketplace_advanced_proposal.sql` is proposal-only and is not a migration.

## Product vision

A cross-sport talent exchange connecting athletes, coaches, clubs, sponsors and brands through verified evidence, transparent reputation, explainable matching, sponsorship opportunities, competitive sponsor bids and provider-mediated payment settlement.

## Product domains

1. Athlete Discovery — all sports, disciplines, cities and verified performance levels.
2. Sponsor Workspace — organization profile, campaigns, budget ranges, filters for sport/city/verified performance level, candidate shortlists and brand assets.
3. Reputation Engine — explainable score built only from verified evidence and completed collaborations.
4. AI Matchmaking — ranked candidates with human-readable reasons, confidence and model version.
5. Reverse Bidding — athletes publish sponsorship opportunities; verified sponsors submit offers.
6. Contract & Escrow Orchestration — contract milestones, provider payment references, fee snapshots, release/refund/dispute records.
7. Brand & Badge Studio — contract-bound sponsor logo placement and badges with clear earned/verified/purchased distinctions.

## Advanced data model

All advanced tables use the `sports_market_` prefix:

| Table | Purpose |
|---|---|
| `sports_market_athlete_performance` | Structured sport-specific performance level and verified result filters |\n| `sports_market_athlete_evidence` | Coach endorsement, verified history and supporting evidence |
| `sports_market_reputation_events` | Immutable score-affecting evidence events |
| `sports_market_reputation_snapshots` | Versioned 0–100 score and confidence |
| `sports_market_sponsor_campaigns` | Sponsor campaign, target sports/cities and budget |
| `sports_market_match_recommendations` | Explainable model recommendations |
| `sports_market_opportunities` | Athlete-initiated sponsorship needs |
| `sports_market_bids` | Sponsor offers against athlete opportunities |
| `sports_market_sponsor_brand_assets` | Sponsor-owned logo files with malware scan and approval state |\n| `sports_market_brand_placements` | Approved sponsor logo placement tied to a contract and approved asset |
| `sports_market_payment_intents` | Payment-provider orchestration metadata |
| `sports_market_ledger_entries` | Append-only reconciliation records |
| `sports_market_sponsor_subscriptions` | Sponsor plan status and provider reference |
| `sports_market_badges` | Badge catalog and award criteria |
| `sports_market_athlete_badges` | Badge awards and status |

The original three tables remain the base profile, sponsor and contract entities. This proposal adds new tables only; it does not alter the base schema or existing tenant tables.

## Reputation policy

- Score range: 0–100, with a published version identifier and confidence label.
- Inputs: verified career/competition evidence, authorized coach endorsements, completed sponsorships and authenticated sponsor feedback.
- Sponsor feedback is accepted only for a completed, linked contract and should be abuse-checked.
- Corrections, appeals and reversals are auditable events; score snapshots are recomputed, never silently edited.
- Display component-level explanations and evidence count; avoid presenting a score as an objective measure of human worth or future success.
- Purchased badges, paid subscriptions and paid promotion never affect reputation or organic ranking.
- Do not use sensitive personal characteristics in scoring or matching.

## AI matchmaking

The first release should be a transparent ranking/recommendation service, not an opaque autonomous decision-maker. Candidate features: sport/discipline fit, city/region fit, campaign budget fit, verified performance level, evidence confidence, audience/brand-safety fit where lawfully supplied, availability and deliverable fit.

Each recommendation stores:
- model/rules version,
- score and confidence,
- positive and negative match reasons,
- campaign and athlete references,
- generated timestamp.

Sponsors can inspect why a candidate was suggested and manually shortlist or dismiss. The model must not infer protected attributes, use under-18 profiles, or let paid badges alter organic match scores. Keep a rules-based baseline before introducing an external AI model.

## Reverse bidding

Athletes can publish a scoped opportunity: target sponsorship amount, deliverables, duration, sports category and expiry. Only verified sponsors may bid. Offers are private to the athlete and the bidding sponsor until the athlete chooses to disclose or shortlist them. No public auction pressure or automated award. Athlete acceptance creates a proposed contract; it does not itself sign or execute a contract.

## Escrow and payments — hard boundary

The proposed tables are an orchestration and reconciliation model, **not a custodial wallet**. METATYA must not hold customer funds in an ordinary database balance or claim to provide regulated escrow. Actual funds must be handled by an appropriately licensed/approved payment provider for the relevant jurisdiction.

Required lifecycle: payment intent → provider authorization/hold → contract milestone evidence → authorized release → provider settlement; with refund, chargeback and dispute branches. Every callback must be signature-verified, idempotent and reconciled against provider references. Commission and net payout are snapshotted server-side under an approved fee policy. No client may write ledger entries or change payment state.

## Brand placement

Sponsor logo placement is permitted only when:
- a valid contract exists,
- sponsor identity is verified,
- the athlete has approved the placement,
- logo asset is checked and served from controlled storage,
- placement is within its approved start/end window.

Display the relationship clearly as sponsorship/advertising. End or revoke placement when the contract expires or is terminated. Never silently add a sponsor logo to an athlete's profile.

## Revenue model

1. Transaction commission on completed and payable sponsorship agreements.
2. Sponsor subscriptions for campaign tools, advanced search, workflow seats and analytics.
3. Optional paid badge products, clearly marked as purchased and never represented as proof of sporting performance or verification.

No price, commission percentage or plan entitlement is hard-coded in this phase. Fee policy and subscription entitlements require owner approval and legal/accounting review.

## Proposed Next.js route map

| Route | Purpose | Activation gate |
|---|---|---|
| `/marketplace` | Public athlete discovery and onboarding | Existing base module |
| `/marketplace/sponsor` | Sponsor workspace and filters | Sponsor verification + score RLS |
| `/api/marketplace/matches` | Campaign candidate recommendations | Match engine + policies |
| `/api/marketplace/opportunities` | Athlete sponsorship needs | Athlete role + RLS |
| `/api/marketplace/bids` | Verified sponsor offers | Sponsor role + RLS |
| `/api/marketplace/reputation` | Score and evidence summary | Public/private projection policies |
| `/api/marketplace/payments` | Provider payment lifecycle | Approved provider + legal review |
| `/api/marketplace/brand-placements` | Contract-bound sponsor logo | Consent + asset validation |

Routes that are not safe to activate yet must return an explicit unavailable response; they must not simulate payment, AI or verification success.

## Security, privacy and governance

- Shared Supabase Auth and global marketplace roles; do not mix global roles with tenant membership roles.
- All advanced tables have RLS enabled and forced; initial proposal intentionally grants no client access. Add narrowly scoped policies only after isolated integration tests.
- Server-only service credentials; no service role in browser bundles.
- Under-18 users remain excluded from discovery, matchmaking, bids and sponsor outreach in the initial release. A future guardian-mediated product requires separate design and approval.
- Validate upload type, size, malware scan status and ownership for brand assets.
- Rate-limit bid creation, feedback, sign-up and matching endpoints; add anti-fraud and abuse review.
- Keep an audit trail for verification, evidence decisions, score changes, bids, contract state, fee calculation and payment provider callbacks.

## Delivery gates

1. Reconcile historical migration sources.
2. Review this additive SQL proposal and its FK/index assumptions.
3. Implement RLS/grants for each advanced table and test positive and negative access paths in an isolated database.
4. Build and audit operator workflows for evidence and sponsor verification.
5. Implement versioned reputation calculations and rules-based matching with test fixtures.
6. Integrate a compliant payment provider only after jurisdiction, contracting and compliance review.
7. Complete brand asset scanning, consent, and placement expiry controls.
8. Run typecheck, lint, unit/integration tests and production build.
9. Obtain explicit owner approval before any migration, provider activation or production deployment.

## Explicit non-actions

No migration was run; no live database, Auth settings, existing table, existing RLS policy, payment provider, wallet balance, or production deployment was changed.
