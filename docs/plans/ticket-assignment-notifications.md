# Implementation Plan: Assignment Notifications

## Status

Drafted alongside [the spec](../specs/ticket-assignment-notifications.md) and
[ADR-022](../decisions/022-assignment-notifications.md). Ships in the same pull request as the
assignment UI (issue #81).

## Task 1: Schema and migration

- Files: `schema.ts`, a generated migration in `apps/api/drizzle`.
- Acceptance: `notification_type` enum, `type` column defaulting to `STATUS_CHANGE`, nullable
  statuses, and the check constraint.

## Task 2: Write assignment notifications

- Files: `ticket-repository.ts`, `postgres-ticket-repository.ts`, `ticket-route.ts`, and tests.
- Acceptance: the spec's rules, in one transaction with the ticket row locked.
- Verify: integration tests fail first, then pass.

## Task 3: Read path

- Files: notification contract, repository, Postgres repository, ticket-update repository, tests.
- Acceptance: `type` and nullable statuses in the API; the owner panel ignores assignment rows.

## Task 4: Bell UI and example data

- Files: `notification-api.ts`, `NotificationPane.tsx`, `example-data.ts`, and tests.
- Acceptance: both assignment messages render. Example data gives Terry one unread `ASSIGNED`
  notification.

## Task 5: Documentation

- Files: README, AGENTS.md, and amendment notes in the assignment UI and status notification specs.

### Checkpoint: Complete

Formatting, linting, type checking, migrations, tests, coverage, build, and smoke checks pass.
