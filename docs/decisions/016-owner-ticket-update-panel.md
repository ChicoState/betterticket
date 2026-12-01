# ADR-016: Derive Owner Ticket Updates with Separate Read State

## Status

Accepted

## Date

2026-12-01

## Context

Owners need a home-page summary of active tickets, including new suggested solutions, comment
counts, and status changes. Status notifications already persist status history, while replies
already persist solution/comment activity. The existing bell marks all status notifications read
at once and cannot represent per-ticket panel viewing.

## Decision

- Add a per-user, per-ticket `seen_through` marker for the update panel.
- Derive panel activity from `ticket_replies` and existing status `notifications`; do not duplicate
  those records in a new event table.
- Keep panel and bell read state independent.
- Treat ticket creation as the initial cutoff when no marker exists.
- Keep replies anonymous and count all new comments.
- Limit the panel to non-completed tickets owned by the session user: `OPEN`, `UNDER_REVIEW`,
  `IN_PROGRESS`, and `RESOLVED`. A resolved ticket remains actionable until its owner confirms it
  as `COMPLETED`.

## Alternatives Considered

### Extend notification rows to all reply activity

Rejected because it would change the bell contract and couple panel grouping to global mark-all-read
behavior.

### Add a duplicate ticket activity event log

Rejected because replies and status notifications already contain the required durable facts. A
second event store would add transactional writes, backfill rules, and drift risk.

### Add reply authorship to exclude owner comments

Deferred. Reply anonymity is an accepted product decision, and attribution is not needed to deliver
the requested panel.

## Consequences

- PostgreSQL gains one small read-marker table and bounded aggregate queries.
- Existing activity appears new on first use.
- The panel may count an owner's own anonymous comment.
- The bell and panel can temporarily show the same status change as unread independently.
- Resolved tickets remain in the panel until their owner confirms completion.
