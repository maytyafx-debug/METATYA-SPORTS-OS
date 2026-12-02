# Public Facility Booking Contract

Status: implemented on the feature branch; CI and isolated migration replay are required.

## Publication
The sports facility table has two additive flags: is_public and public_booking_enabled. Both default to false. Public discovery returns only explicitly published active facilities and a safe field allowlist through a security-definer RPC.

## Public calendar
The public calendar returns only start/end intervals for approved bookings of an explicitly published facility. It never returns applicant identity, booking title, purpose, attendee information, decision notes, or pending requests. It is an informational snapshot, not a guarantee of availability at submission time.

## Request intake
Anonymous requests are stored in sports_public_facility_inquiries, separate from sports_facility_bookings. The database RPC validates facility publication, request consent, date range, duration, attendee count against capacity, and limits a contact fingerprint to three requests per 24 hours. The table has FORCE RLS and no direct anonymous grants.

## Internal review
Only active owner/admin/staff users can view and update the inquiry queue. Accepting a request means accepted for follow-up only; it does not create a confirmed booking. Staff must create and approve the operational booking through the existing authenticated workflow, which retains its overlap protection and audit trail.

## Boundaries
No live Supabase SQL, Netlify setting, secret, deployment, or publication toggle was changed. Existing facilities remain private by default. Data retention and notification integrations remain production-readiness decisions.


## Operating hours and maintenance calendar
- Weekly hours are stored in the facility's IANA timezone (Asia/Tehran by default).
- Managers can configure all seven weekdays and record maintenance, closures, or internal events.
- Once weekly hours are configured, the database rejects approval outside the facility's local opening window.
- Active maintenance/closure blocks are included in public busy intervals without exposing their reasons.
- Existing approved reservations cannot be overlapped by a new block; a booking cannot be approved across an active block.
- The internal management calendar is at the facility operations page. Until weekly hours are configured, the UI warns that no opening-hours restriction is being enforced.
