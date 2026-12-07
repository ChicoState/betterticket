# Spec: Baseline Ticket Creation

## Objective

Deliver issue #30 as the first BetterTicket product slice. A signed-in visitor can describe a problem, submit it, and receive confirmation only after the ticket has been stored in PostgreSQL. They can publish under their display name or choose to post anonymously. Since [ADR-018](../decisions/018-require-sign-in.md), `POST /api/tickets` returns `401 AUTHENTICATION_REQUIRED` without a session, and `/new` shows signed-out visitors a sign-in prompt.

## Contract

`POST /api/tickets` accepts JSON with:

- `title`: required, trimmed, 1–160 characters.
- `description`: required, trimmed, 1–5,000 characters.
- `setup`: required, trimmed, 1–3,000 characters.
- `additionalInformation`: optional, trimmed, at most 3,000 characters.
- `postAnonymously`: optional boolean; when true, a signed-in creator is retained privately but is not publicly identified.
- `visibility`: optional `PUBLIC`, `AUTHENTICATED`, or `PRIVATE`; defaults to `PUBLIC`. Restricted
  visibility requires a signed-in creator.

Unknown fields are rejected. A successful response is `201` and contains the stored ticket's UUID,
submitted fields, `OPEN` status, selected visibility, computed `canReply`, nullable `createdByName`,
and ISO-8601 creation/update timestamps. The server derives creator attribution only from the session;
a client cannot submit a creator identity. Invalid requests return `400` with a stable error object
and are not persisted.

## Tech Stack and Structure

- `apps/api`: Fastify 5 API, Drizzle ORM, PostgreSQL schema, and versioned migrations.
- `apps/web`: React 19/Vite 7 single-page ticket form.
- Ticket-specific contract, route, repository, component, and tests remain in focused modules so later fields can be added additively.

## Commands

```sh
docker compose --profile tools run --rm toolchain pnpm db:migrate
docker compose --profile tools run --rm --service-ports toolchain pnpm dev
docker compose --profile tools run --rm toolchain pnpm test
docker compose --profile tools run --rm toolchain pnpm coverage
```

## Code Style

Use strict TypeScript, camelCase API fields, uppercase enum values, explicit input/output types, and boundary validation:

```ts
export interface CreateTicketInput {
  title: string;
  description: string;
  setup: string;
  additionalInformation?: string;
}
```

## Testing Strategy

- API route tests prove valid creation, normalization, validation failures, and stable errors.
- PostgreSQL integration tests prove a created ticket survives a database round trip.
- React component tests prove form submission, pending state, success confirmation, and server errors.
- The repository-wide 50% floor applies to lines, functions, branches, and statements.

## Boundaries

- Always: validate untrusted input, use parameterized Drizzle queries, escape rendered text through React, and version schema changes.
- Ask first: add contact data or new workflow transitions. Creation-time attachments are specified
  separately in [ticket attachments](ticket-attachments.md).
- Never: store production secrets, accept unknown request properties, or expose database errors to clients.

## Success Criteria

- A signed-in visitor can submit the four approved fields; a signed-out request is rejected with `401`.
- A signed-in visitor can choose whether their display name or `Anonymous` appears publicly.
- The ticket is stored in PostgreSQL with server-generated ID, status, and timestamps.
- Invalid or oversized input is rejected without a database write.
- The UI is keyboard accessible and reports submission success or failure.
- Quality, coverage, build, migration, and smoke checks pass.

## Open Questions

None for this slice. Authentication, ownership, reading tickets, and technician workflows remain deferred.
