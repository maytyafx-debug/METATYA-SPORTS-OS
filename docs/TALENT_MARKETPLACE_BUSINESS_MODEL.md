# METATYA Talent Marketplace — Business Model

**Status:** Approved as a new revenue-stream design; commercial terms remain to be decided.
**Product:** Cross-sport athlete discovery and sponsorship marketplace.

## Value proposition

The marketplace connects athletes from all sports and disciplines with brands, companies, local businesses, sports organizations, and other eligible sponsors. Athletes receive a structured public profile and access to sponsorship opportunities. Sponsors receive searchable, comparable athlete profiles and a managed request/contract workflow.

## Revenue stream: sponsorship commission

METATYA earns a commission from sponsorship contracts successfully concluded through the marketplace.

### Proposed commercial logic

1. Athlete creates a profile and submits sports history, achievements, records, location, and sponsorship objectives.
2. METATYA performs profile and eligibility verification before public listing.
3. Sponsor registers an organization profile and completes sponsor verification.
4. Verified sponsor sends a proposal to an eligible athlete.
5. Parties negotiate the scope, deliverables, duration, amount, and payment schedule.
6. Contract is accepted and signed through the approved contract workflow.
7. Commission is calculated using the platform fee policy version attached to the contract.
8. Commission becomes payable only according to the approved collection and settlement rules.
9. METATYA records payment, refund, dispute, waiver, and settlement events for reconciliation.

## Commission policy — decisions intentionally open

The following values must not be hard-coded until approved by the business owner:

- Commission percentage or tiered rate.
- Whether the rate is paid by the sponsor, athlete, or shared between parties.
- Whether the commission base includes taxes, bonuses, in-kind benefits, or reimbursed expenses.
- Collection method and payment processor.
- Payment schedule and due date.
- Refund, cancellation, default, and dispute rules.
- Minimum/maximum commission and any negotiated exceptions.
- Applicable tax, invoicing, consumer, advertising, and sports-contract requirements by jurisdiction.

The database proposal therefore leaves `commission_rate` and `commission_amount` unset at request creation. The rate must be snapshotted to the contract only by a controlled server-side workflow after the parties accept the commercial terms. The client must never set or edit commission values.

## Revenue recognition and reporting

- A submitted request is not revenue.
- A draft or unsigned agreement is not revenue.
- The marketplace commission is recognized only when the contract reaches the fee policy's defined earning event and the payment is collected or otherwise becomes enforceably due under the approved accounting policy.
- Track gross contract value, commission rate, commission amount, currency, payment status, refund/chargeback, waiver, and net settlement separately.
- Support both monetary and in-kind sponsorships, but define a documented valuation method before calculating commission on non-cash benefits.
- Reports must distinguish requested, negotiated, accepted, signed, completed, payable, paid, refunded, and disputed values.

## Additional revenue streams proposed for product design\n\n- **Sponsor subscriptions:** tiered access to advanced search, saved filters, campaign workspaces, shortlists, team seats and analytics. Pricing and entitlements require separate approval.\n- **Optional badges:** paid cosmetic or promotional profile badges, clearly labeled as purchased. Payment cannot grant earned/verified status or improve reputation, organic ranking or AI matching.\n\n## Other potential revenue streams (future, not part of this approval)

- Optional premium athlete profile tools.
- Sponsor campaign management and analytics subscriptions.
- Verified talent scouting reports.
- Managed sponsorship services.
- Organization/club talent-pipeline subscriptions.

These are future hypotheses, not committed pricing or current revenue.

## Trust, safety, and compliance

- No pay-to-win ranking; sponsored placement must be clearly labeled.
- Verification status must be visible and auditable.
- Protect athlete personal information and do not publish contact details by default.
- The initial release excludes under-18 athletes from public discovery and sponsor requests. Any future minor-athlete pathway requires verified guardian consent, age-appropriate safeguards, and guardian-mediated communication.
- Use clear contract templates, deliverable definitions, cancellation terms, and dispute handling.
- Review applicable advertising, tax, payment, privacy, child-safeguarding, and sports-governance requirements before public commercial launch.
