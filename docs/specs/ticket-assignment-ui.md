# Spec: Assigning Tickets to IT Team Members

## Objective

Deliver issue #81: an IT team member (a user whose role is `TECHNICIAN`) can assign a ticket to
any IT team member from the web app, and anyone who can see a ticket can tell who is working on it.
This adds the frontend that [the #13 spec](technician-assignment.md) left out, plus the two API
additions the screen needs. The assignment rules of ADR-003 are unchanged.

## Contract

- `GET /api/technicians` returns `{ "technicians": [{ "id", "name" }] }` for every user whose
  stored role is `TECHNICIAN`, ordered by name and then id. It returns
  `401 AUTHENTICATION_REQUIRED` without a valid session and `403 FORBIDDEN` for a non-technician.
  The response is `Cache-Control: private, no-store`. Usernames, roles, and other account fields are
  not returned.
- Every ticket response (create, detail, list, status, reply status, assignment) gains
  `assignedTechnicianName`: the assigned technician's name, or `null` when the ticket is
  unassigned. `assignedTechnicianId` is unchanged.
- `PATCH /api/tickets/:ticketId/assignment` is unchanged.

## User Experience

- Ticket detail shows an "Assigned to" row for every viewer: the technician's name or
  "Unassigned".
- A technician additionally sees a labelled select listing "Unassigned" and every technician
  (their own entry marked "(you)"), and an "Assign to me" button when the ticket is not already
  theirs. Changing the select saves immediately; there is no separate save button.
- While saving, the controls are disabled. Success is announced politely ("Assigned to Ana." or
  "Ticket unassigned."); failure shows an alert and leaves the previous assignee selected.
- If the technician list cannot be loaded, the select is replaced by an error with a retry button;
  "Assign to me" still works because it needs only the current user.
- Each ticket in the ticket list shows "Assigned to {name}" or "Unassigned".
- Assignment does not change ticket status.

> **Amended by ADR-022:** assignment now notifies the new and previous assignees, except the
> technician who made the change. See `docs/specs/ticket-assignment-notifications.md`.

## Testing Strategy

- API route tests: the technician list's authentication, authorization, ordering, response shape,
  and caching; `assignedTechnicianName` on ticket responses.
- PostgreSQL integration tests: technician listing excludes regular users; ticket reads and lists
  return the assignee's name and `null` when unassigned.
- Component tests: read-only assignee display, the technician select and "Assign to me", success,
  failure rollback, technician-list failure and retry, and the list card label.

## Boundaries

- Always: resolve the caller's role from the session for both endpoints, and verify the target
  is a technician on the server.
- Never: return usernames, password hashes, or roles from the technician list; trust a role sent by
  the browser.
- Out of scope: assignment notifications, multiple assignees, filtering or sorting the list by
  assignee, and assignment history.

## Success Criteria

- A technician can assign, reassign, and unassign a ticket from its detail page.
- Every viewer of a ticket sees who it is assigned to, on the detail page and in the list.
- Regular users and visitors cannot list technicians or change an assignment.
- Required tests and repository quality gates pass.
