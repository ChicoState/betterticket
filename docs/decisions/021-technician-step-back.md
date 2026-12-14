# ADR-021: Let Technicians Move a Ticket Back One Stage

## Status

Accepted on 2026-12-02 (proposed 2026-11-18). Supersedes the "no backward transitions" rule of
[ADR-007](007-technician-status-updates.md); [ADR-010](010-technician-status-updates-and-owner-notifications.md)
is otherwise unchanged.

## Context

Technicians can only move a ticket forward, so a mis-click, or a fix that turns out not to work,
leaves the ticket at a stage that is no longer true and has no way back. ADR-007 rejected backward
moves because they could make the public timeline ambiguous.

## Decision

- `PATCH /api/tickets/:ticketId/status` also accepts the stage immediately before the current one.
  The allowed moves are therefore one stage forward (up to `RESOLVED`) or one stage back.
- A `COMPLETED` ticket cannot be moved back by a technician: completion is the owner's
  confirmation, and owners reopen through their own controls.
- Skipped stages in either direction stay rejected with `400 INVALID_STATUS_TRANSITION`.
- A backward move notifies the ticket's creator through the same path as a forward move
  ("Resolved to In progress").
- The ticket detail page shows technicians a "Move back to …" button beside "Move to …".

## Alternatives Considered

- **Let technicians pick any stage.** Rejected: skipping stages makes the timeline harder to trust
  and creates noisy jumps for owners.
- **Back without notifying the owner.** Rejected: a ticket that was "Resolved" and is now
  "In progress" is exactly the kind of change the owner needs to hear about.

## Consequences

- The transition rule in `canTechnicianChangeStatus` changes; no migration is needed.
- A status history remains deferred; notifications still serve as the audit trail for owned tickets.
