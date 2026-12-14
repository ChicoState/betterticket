# Implementation Plan: Assigning Tickets to IT Team Members

## Status

Drafted for issue #81 alongside [the spec](../specs/ticket-assignment-ui.md) and
[ADR-020](../decisions/020-ticket-assignment-ui.md). Built on ticket search (issue #84, merged in
PR #92). The same pull request also ships [ADR-021](../decisions/021-technician-step-back.md)
(technicians may move a ticket back one stage) as a separate commit.

## Task 1: Assignee name on ticket responses

- Files: `ticket-repository.ts`, `postgres-ticket-repository.ts`, `ticket-contract.ts`,
  `ticket-route.ts`, and their tests.
- Acceptance: ticket reads and lists join the assigned technician's name through a users alias;
  every ticket response includes `assignedTechnicianName`.
- Verify: integration and route tests fail first, then pass.

## Task 2: Technician list endpoint

- Files: `auth-repository.ts`, `postgres-auth-repository.ts`, a new `technician-route.ts`,
  `app.ts`, test doubles, and tests.
- Acceptance: `GET /api/technicians` follows the spec contract and reuses `requireTechnician`.
- Verify: route tests for 401/403/200 and caching; integration test for role filtering and order.

### Checkpoint: Backend

API tests, type checking, and lint pass before UI work.

## Task 3: Assignment UI

- Files: `ticket-api.ts`, a new `TicketAssignment.tsx`, `TicketDetail.tsx`, `TicketList.tsx`,
  `styles.css`, and component tests.
- Acceptance: the user experience described in the spec.
- Verify: component tests first, then a browser check with example data.

## Task 4: Documentation

- Files: README, AGENTS.md.
- Acceptance: docs describe the endpoint and the UI. The example data already assigns tickets to
  Terry and Tina, so it needs no change.

### Checkpoint: Complete

Formatting, linting, type checking, migrations, tests, coverage, build, and smoke checks pass.

## Risks and Mitigations

| Risk                                      | Mitigation                                                   |
| ----------------------------------------- | ------------------------------------------------------------ |
| Technician list leaks account details     | Return only id and name; technician-only; `no-store`.        |
| Stale technician list after a role change | Server re-validates the target; the UI shows the 400 error.  |
| Search branch changes before it merges    | Rebase onto `main` after #84 merges and rerun quality gates. |
