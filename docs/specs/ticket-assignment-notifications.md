# Spec: Assignment Notifications for IT Team Members

> Status: **Approved** 2026-12-02 (ADR-022 accepted). Follows issue #81.

## Objective

An IT team member (a user whose role is `TECHNICIAN`) learns from the notification bell when a
ticket is assigned to them, and when a ticket they were assigned to is reassigned to someone else
or unassigned. This amends [the assignment UI spec](ticket-assignment-ui.md), which sent no
notifications for assignment, and reuses the bell from
[the status notification spec](ticket-status-notifications.md).

## Rules

When `PATCH /api/tickets/:ticketId/assignment` changes the assignee from `old` to `new`:

1. If `new` is set and is not the acting technician, `new` receives an `ASSIGNED` notification.
2. If `old` is set and is not the acting technician, `old` receives an `UNASSIGNED` notification.
3. Nobody is notified about their own action. "Assign to me" notifies only the previous assignee.
4. A request that keeps the same assignee creates no notification.
5. The assignment and its notifications are written in one transaction. The ticket row is locked
   while the previous assignee is read, so two concurrent reassignments cannot both notify the
   same previous assignee.
6. Notifications are in-app only. Email settings do not change (email delivery is not active).

## Contract

- `Notification` gains `type`: `"STATUS_CHANGE" | "ASSIGNED" | "UNASSIGNED"`.
- `previousStatus` and `newStatus` become nullable. They are set for `STATUS_CHANGE` and `null`
  for the assignment types.
- `GET /api/notifications` and `POST /api/notifications/read` are otherwise unchanged. The
  recipient is still resolved only from the session.
- The owner ticket-update panel (ADR-016) counts and shows only `STATUS_CHANGE` notifications.

## Persistence

`notifications` gains `type` (`notification_type` enum, default `STATUS_CHANGE`, so existing rows
remain status changes). `previous_status` and `new_status` become nullable, and a check constraint
requires both for `STATUS_CHANGE` and neither for the assignment types. The migration is generated
by Drizzle.

## User Experience

- The bell pane shows "You were assigned to _Printer offline_" and "You are no longer assigned to
  _Printer offline_", with the timestamp and ticket link that status notifications have.
- Unread counting, polling, and mark-all-read behave exactly as for status notifications.

## Testing Strategy

- Contract and route tests: the new `type` field and nullable statuses; the route passes the acting
  technician to the repository.
- PostgreSQL integration tests: notifications for assign, reassign, unassign, self-assign, and
  same-assignee requests; nothing written when the target is invalid or the ticket is missing; the
  check constraint; the owner panel ignores assignment notifications.
- Component tests: the pane renders both assignment messages.

## Boundaries

- Always: derive the actor and recipients on the server; scope every read by the session user.
- Never: accept a recipient from the client, or expose one technician's notifications to another.
- Out of scope: email delivery or an email preference for assignment, notifying the ticket owner
  about assignment, and actor names in the message.
