# Spec: Require Sign-In to Create Tickets and Reply

## Objective

Keep ticket browsing open to signed-out visitors, but require an account to create a ticket or post a
reply. See [ADR-018](../decisions/018-require-sign-in.md).

User stories:

- As a signed-out visitor, I can still browse, search, and read `PUBLIC` tickets, their replies, and
  their attachments.
- As a signed-out visitor who wants to create a ticket or reply, I am told to sign in and, after
  signing in, I return to the page I was on.
- As a signed-in user, everything I could do before still works.
- As an API caller without a session, ticket and reply creation reject me with `401`.

## Contract

These routes now require a session. Without one they return `401` with:

```json
{ "error": { "code": "AUTHENTICATION_REQUIRED", "message": "Authentication is required" } }
```

| Route                           | Previously allowed signed-out |
| ------------------------------- | ----------------------------- |
| `POST /api/tickets` (JSON)      | `PUBLIC` tickets only         |
| `POST /api/tickets/:id/replies` | Replies to `PUBLIC` tickets   |

Both routes check the session before validating the request or looking up the ticket, so a
signed-out caller gets `401` for any input and cannot learn whether a ticket exists. Multipart ticket
creation already required a session and is unchanged.

Reading routes stay as they are: signed-out visitors can list, search, and read `PUBLIC` tickets,
replies, attachments, and vote tallies. Visibility rules from ADR-008 are unchanged.

## Pages

- `/new`: signed-out visitors see a "Sign in to create a ticket" panel with a link to sign in, in place
  of the form. While the session is still loading, a neutral loading message is shown instead. The
  form no longer has signed-out branches (the "Anonymous visitors can create public tickets only" hint,
  disabled visibility options, and the attachment sign-in note).
- Ticket page replies: signed-out visitors see the replies and a "Sign in to reply" panel with a link
  to sign in, in place of the reply form. The "shown as Anonymous" hints are removed.
- Sign-in links go to `/?next=<current path>`. After signing in, the app navigates to `next` when it is
  a same-origin relative path (starts with `/`, not `//` or `/\`), and to `/tickets` otherwise. A
  signed-in visitor opening `/?next=…` is sent to the same place.
- The gateway's "Continue anonymously" link becomes "Browse tickets without signing in", and its intro
  copy says an account is needed to create tickets or reply.
- Tickets and replies with no creator, or posted with "Post anonymously", still display `Anonymous`.

## Tech Stack and Structure

Unchanged. API changes are in `apps/api/src/tickets/ticket-route.ts`. Web changes are in
`apps/web/src/App.tsx`, `apps/web/src/auth/` (including a small return-path helper), and
`apps/web/src/tickets/TicketForm.tsx` and `TicketReplies.tsx`.

## Testing Strategy

- API route tests: both routes return `401 AUTHENTICATION_REQUIRED` without a session for every
  visibility and for invalid input, and do not call the repository; signed-in behaviour is unchanged; signed-out reads still
  work.
- Web tests: `/new` shows the sign-in panel when signed out and the form when signed in; the reply area
  shows the sign-in panel when signed out; sign-in links carry the current path; the return-path helper
  accepts relative paths and rejects `//evil.example`, `/\evil.example`, `https://evil.example`, and
  missing values.

## Boundaries

- Always: derive identity only from the server-side session; check the session before ticket lookups
  on write routes; validate return paths.
- Ask first: restricting signed-out reading, removing "Post anonymously", or changing historic data.
- Never: delete or reassign existing tickets or replies; accept identity from the browser.

## Success Criteria

- No ticket or reply can be created without a session.
- Signed-out visitors can still read `PUBLIC` tickets, replies, and attachments.
- Signed-out visitors who try to create or reply are pointed to sign in and return afterwards.
- Every existing signed-in workflow still passes its tests.
- Quality, coverage, build, migration, and smoke checks pass.

## Open Questions

- Should "Post anonymously" be kept long-term?
