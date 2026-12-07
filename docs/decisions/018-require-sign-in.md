# ADR-018: Require Sign-In to Create Tickets and Reply

## Status

Accepted

## Date

2026-12-02

## Context

BetterTicket began before accounts existed, so ADR-001 and ADR-004 let signed-out visitors create
tickets and reply. Public registration (ADR-004), server-side sessions (ADR-003), visibility
(ADR-008), reply attribution (ADR-017), voting, and notifications have since made the product
account-centred. Signed-out writes bypass attribution, notifications, and ownership, and are the main
abuse risk ADR-001 left open. The product owner wants signed-out visitors to keep reading tickets but
to need an account to create one or reply.

## Decision

- `POST /api/tickets` and `POST /api/tickets/:id/replies` require a valid server-side session and
  return `401 AUTHENTICATION_REQUIRED` without one. The reply route checks the session before looking
  up the ticket.
- Signed-out reading is unchanged: `PUBLIC` tickets, replies, attachments, and vote tallies stay
  readable without an account (ADR-002, ADR-008).
- The web app replaces the ticket form and reply form with sign-in prompts for signed-out visitors.
  Sign-in links carry the current path, and the app returns there after sign-in only when the path is
  a same-origin relative path, to prevent an open redirect.
- Signed-in users may still use "Post anonymously" to hide their display name.
- Existing tickets and replies with no creator are kept and still display as `Anonymous`.

This decision supersedes the signed-out creation portion of ADR-001, the signed-out reply portions of
ADR-004 and ADR-017, and ADR-008's allowance for signed-out `PUBLIC` ticket creation and replies.
Their remaining decisions stay accepted.

## Alternatives Considered

### Require sign-in for all ticket access

Rejected by the product owner: browsing without an account helps people find existing answers before
they register.

### Remove "Post anonymously" as well

Deferred: it does not create unauthenticated access, and some users rely on it to report issues
without their name being shown.

### Delete or reassign historic signed-out tickets and replies

Rejected: it would destroy support history, and a placeholder user would wrongly suggest ownership.

## Consequences

- Every new ticket and reply has an owner, so notifications, history, and attribution cover all new
  content.
- Registration is now the only unauthenticated write path.
- The repository still accepts a missing creator for historic data and defence in depth.
