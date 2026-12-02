# Implementation Plan: Ticket Update Panel

## Overview

Implement the approved ticket-update panel spec and ADR-016 as three verified slices.

## Tasks

- [x] Add `ticket_update_reads`, update contracts/repositories/routes, and cover the authenticated
      paginated summary and detail/read APIs with route and PostgreSQL integration tests.
- [x] Add the validated web client and accessible update panel with component tests, then place it
      above the ticket queue for authenticated users.
- [x] Update example/documentation status as needed and run migration, format, lint, typecheck,
      tests, coverage, build, diff, and smoke checks.
- [x] Keep `RESOLVED` tickets in the update panel until the owner marks them `COMPLETED`, with
      repository and component regression coverage.
- [ ] Run interactive browser checks when a Chrome DevTools or Playwright browser runtime is
      available; neither is configured in the current workspace session.

## Architecture Decisions

- Derive activity from replies and status notifications instead of creating a second event log.
- Keep a per-owner, per-ticket panel cutoff separate from notification `readAt`.
- Fetch bounded summaries first and lazy-load full solution text on expansion.

## Risks and Mitigations

| Risk                           | Mitigation                                                         |
| ------------------------------ | ------------------------------------------------------------------ |
| Cross-user data exposure       | Every repository query includes the session user and ticket owner. |
| Read races hide newer activity | Advance only through the latest activity returned to the browser.  |
| Large owner history            | Cursor pagination, bounded pages, and lazy detail requests.        |
| Bell behavior changes          | Panel reads never update notification rows.                        |
