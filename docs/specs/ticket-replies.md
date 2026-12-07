# Spec: Baseline Ticket Replies

## Objective

Let the person who submitted a ticket and the technicians working on it hold a conversation on the ticket's page. Anyone allowed to view a ticket can read its replies, but posting requires a signed-in account ([ADR-018](../decisions/018-require-sign-in.md)). Replies show the author's display name, while historical replies without an author display as `Anonymous`; see [ADR-017](../decisions/017-reply-author-attribution.md).

## Contract

Authenticated reply voting extends this baseline with public vote totals and a private viewer selection; see [reply voting](reply-voting.md) and [ADR-012](../decisions/012-authenticated-reply-voting.md). Reply posting and reading remain public.

A reply has this shape:

```json
{
  "id": "5d4c1f0e-6f0a-4a57-9d0b-3a0b6a1f2c11",
  "ticketId": "cc04d84c-9aee-4d35-8af3-999d861aaed6",
  "body": "Have you tried a different charger?",
  "createdByName": "Uma User",
  "createdAt": "2026-10-07T18:00:00.000Z"
}
```

`createdByName` is the creator's current display name or `null` for a historical signed-out or
deleted creator. The API never accepts or exposes a reply creator ID or username.

`GET /api/tickets/:id/replies` returns `200` with `{ "replies": [] }` only when the current viewer
can access the ticket. Replies are ordered oldest first and limited to the 200 most recent for the
ticket. Posting requires a session and returns `401 AUTHENTICATION_REQUIRED` without one, before the
ticket is looked up. Signed-in posting follows the same visibility rule: public and authenticated
tickets allow any signed-in user, and private tickets allow only the creator and technicians.

`POST /api/tickets/:id/replies` accepts `{ "body": "..." }` and returns `201` with the stored reply. `body` is required, must contain a non-whitespace character, and is at most 5,000 characters; surrounding whitespace is trimmed before storage. Unknown fields are rejected.

For both routes an ID that is not a UUID or an invalid body returns `400` with the existing `VALIDATION_ERROR` object, a well-formed ID with no ticket returns `404` with the existing `NOT_FOUND` object, and unexpected failures return `500` with the stable error object and no database details.

Posting a reply does not change the ticket's progress status or `updatedAt`. Replies cannot be edited or deleted. A ticket closed under [ticket closure](ticket-closure.md) returns `409 TICKET_CLOSED` for new replies while retaining its existing replies.

## Pages

`/tickets/:id` shows a "Replies" section below the ticket with loading, empty, error-with-retry, and populated states, followed by a form with one "Your reply" field for signed-in users, or a sign-in link that returns to the ticket for signed-out visitors. Each reply shows its creator's display name or `Anonymous`. A posted reply is appended to the conversation without reloading, the field is cleared, and the result is announced. A failed post keeps the draft and shows an error. The section is not shown when the ticket is missing or failed to load.

## Tech Stack and Structure

Unchanged from [ticket creation](ticket-creation.md). Replies are stored in a new `ticket_replies` table that references `tickets` and is removed with its ticket. The routes and repository methods sit beside the ticket ones in `apps/api/src/tickets` and `apps/api/src/database`; the `TicketReplies` component sits in `apps/web/src/tickets` and is rendered by `TicketDetail`.

## Testing Strategy

- API route tests prove the list shape, the empty list, creation with trimming, the `400` and `404` cases without a write, and the stable error.
- PostgreSQL integration tests prove persistence, per-ticket scoping, oldest-first ordering, the limit keeping the most recent replies, and rejection of a reply to a missing ticket.
- React component tests prove the loading, populated, empty, error, and retry states, posting, duplicate-submission protection, and the failed-post state.

## Boundaries

- Always: derive attribution from the server-side session, render reply text through React, keep the response bounded, validate at the route, and keep database errors out of responses.
- Ask first: add per-reply anonymous posting or author roles, editing or deletion, notifications, attachments, or status changes on reply.
- Never: accept a browser-supplied author or role, expose creator IDs or usernames, or expose fields that are not in the reply contract.

## Success Criteria

- A visitor can read a ticket's replies, oldest first, without signing in.
- A signed-in user can post a reply and see it in the conversation immediately and after a reload.
- A signed-out visitor is asked to sign in instead of being shown the reply form.
- Blank and oversized replies are rejected and never stored.
- Loading, empty, failed loads, and failed posts are reported accessibly.
- Quality, coverage, build, migration, and smoke checks pass.

## Open Questions

- Whether a reply should reopen a ticket or notify anyone once statuses and accounts exist.
- Paging through more than 200 replies on one ticket.
