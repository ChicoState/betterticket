# ADR-020: Show and Change Ticket Assignment in the Web App

## Status

Accepted on 2026-12-02 for issue #81 (proposed 2026-11-18).

## Context

ADR-003 added a technician-only endpoint that assigns one technician to a ticket, but no screen
uses it, and ticket responses carry only the assignee's id. To pick an assignee, technicians
need to know who the technicians are. Everyone who follows a ticket also needs the assignee's
name to know who is working on it.

## Decision

- Add `GET /api/technicians`, which only technicians may call. It returns just the id and name
  of each technician and is never cached.
- Add `assignedTechnicianName` to every ticket response. It is readable by anyone who can read
  the ticket, the same way endorsements already show technician names on solutions.
- Technicians assign from the ticket detail page with a select that saves as soon as it changes,
  plus an "Assign to me" shortcut. The ticket list shows each ticket's assignee as read-only text.
- Assignment remains independent of status and sends no notifications.

## Alternatives Considered

- **Embed the technician list in each ticket response.** Rejected: it repeats the same list on
  every ticket and would expose it to non-technicians.
- **Hide the assignee from non-technicians.** Rejected: technician names are already public on
  endorsements, and ticket creators benefit from knowing who is helping them.
- **A general users endpoint with a role filter.** Rejected: there is no approved account
  directory, and a narrow endpoint keeps the exposed fields small.

## Consequences

- One more technician-only read endpoint, guarded by the existing `requireTechnician`.
- Ticket queries join `users` a second time, through an alias, for the assignee's name.
- Assignment notifications, multiple assignees, and filtering by assignee remain future work.
