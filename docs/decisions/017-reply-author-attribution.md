# ADR-017: Attribute Replies to Signed-In Authors

## Status

Accepted. [ADR-018](018-require-sign-in.md) supersedes the allowance for signed-out replies; every new reply now
has a signed-in author. Historic replies without one still display as `Anonymous`.

## Date

2026-12-01

## Context

ADR-004 made replies anonymous because ticket replies predated general user sign-in. ADR-010 kept
comments and suggested solutions anonymous while attributing only technician endorsements, and
ADR-016 consequently omitted reply authors from the owner update panel. BetterTicket now has public
registration and server-side sessions, and readers need to know who created a comment or solution.
Public tickets must continue to accept signed-out replies.

## Decision

- Store a nullable creator-user relationship on each ticket reply. New signed-in replies take the
  creator exclusively from the server-side session; signed-out and historical replies have no
  creator.
- Show the creator's current display name with comments and suggested solutions. A missing creator,
  including after account deletion, is shown as `Anonymous`.
- Clear the creator relationship when a user is deleted, preserving the reply and its content.
- Expose only nullable `createdByName` in reply and ticket-update solution responses. Never expose a
  reply creator's user ID or username, and never accept creator attribution from the browser.
- Show attribution anywhere reply content is rendered. Comment-only update counts remain aggregate
  counts and do not gain per-comment author data.

This decision supersedes only the reply-anonymity portions of ADR-004, ADR-010, and ADR-016. Their
remaining access, solution, endorsement, and update-panel decisions stay accepted.

## Alternatives Considered

### Require sign-in for every reply

Rejected because public tickets intentionally allow signed-out participation. Such replies can be
represented honestly as `Anonymous` without weakening attribution for authenticated authors.

### Accept a display name in the reply request

Rejected because the server could not verify it and an anonymous visitor could impersonate another
person. Identity comes only from the existing session.

### Store a copied display-name string

Rejected because users already have a canonical display name. A nullable relationship matches
ticket creator attribution, avoids stale duplicate data, and naturally becomes anonymous when the
account is deleted.

## Consequences

- `ticket_replies` gains a nullable foreign key to `users`; existing rows need no backfill.
- Reply and ticket-update solution contracts add nullable `createdByName`.
- Bounded reply and update-detail queries join the creator account without introducing N+1 reads.
- Signed-out posting, reply visibility, voting, endorsements, ordering, and limits remain unchanged.
