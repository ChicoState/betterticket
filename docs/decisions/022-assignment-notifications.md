# ADR-022: Notify Technicians When Their Assignment Changes

## Status

Accepted on 2026-12-02. Amends [ADR-020](020-ticket-assignment-ui.md), which sent no notifications
for assignment, and extends the notification model of
[ADR-010](010-technician-status-updates-and-owner-notifications.md).

## Context

Technicians can now assign tickets to each other from the web app, but the person assigned has no
way to find out except by browsing the ticket list. The notification bell exists, but its table
only records status changes: every row requires a previous and a new status. The owner
ticket-update panel ([ADR-016](016-owner-ticket-update-panel.md)) also reads that table as
"status changes on my tickets".

## Decision

- Add a `type` column to `notifications` with the values `STATUS_CHANGE`, `ASSIGNED`, and
  `UNASSIGNED`. It defaults to `STATUS_CHANGE`, so existing rows keep their meaning.
- Make the status columns nullable, with a check constraint: both are required for
  `STATUS_CHANGE` and both are null for the assignment types.
- When an assignment changes, notify the new assignee (`ASSIGNED`) and the previous assignee
  (`UNASSIGNED`), skipping whoever made the change. Write the change and the notifications in one
  transaction, with the ticket row locked.
- The API exposes `type` and nullable statuses. The owner update panel filters to
  `STATUS_CHANGE`.
- Assignment notifications are in-app only.

## Alternatives Considered

- **A separate `assignment_notifications` table.** Rejected: the bell would need to merge two
  tables for its list, unread count, and mark-read, for no gain in safety.
- **Notify only the new assignee.** Rejected at product review: a technician who loses a ticket
  should hear about it as well, so they stop working on it.
- **Store the actor and show "Terry assigned you…".** Deferred: it needs another user reference
  and a deleted-user rule, and the ticket page already shows the current assignee.

## Consequences

- Clients must handle nullable status fields and switch on `type`. The only client is the web app,
  updated in the same change.
- Any future notification kind adds an enum value and a branch in the check constraint.
