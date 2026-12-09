# ADR-020: Exclude Owner-Authored Replies from the Owner Update Panel

## Status

Accepted

## Date

2026-12-02

## Context

The ticket update panel is a notification-like surface for activity performed by technicians or
other participants on a ticket. ADR-017 added server-side reply ownership, which makes it possible
to distinguish a ticket owner's own comments and suggested solutions from activity they need to be
notified about.

## Decision

- Exclude replies whose server-side `creatorUserId` matches the signed-in ticket owner from that
  owner's update counts, solution details, latest activity timestamp, and read-marker activity.
- Keep anonymous and historical replies as activity because the system cannot reliably associate
  them with the owner.
- Keep technician status notifications unchanged. Owner actions currently create no status
  notification, so no actor field or notification schema change is needed.
- Do not expose creator IDs or change the ticket-update API response shape.

## Alternatives Considered

### Filter only the visible counts

Rejected because owner-authored replies would still move ticket ordering and read cutoffs, causing
the panel to imply that an update exists even when no displayable update remains.

### Add a separate activity log or actor field to notifications

Rejected because reply ownership already exists and owner status actions do not create notifications.
The existing derived activity model is sufficient.

## Consequences

- The update repository adds owner-aware predicates to reply counts, solution details, latest
  activity, and read clamping.
- The public API contracts and frontend components remain unchanged.
- Anonymous replies continue to count as updates, even when posted by someone who may also own the
  ticket, because their identity is intentionally unavailable.
