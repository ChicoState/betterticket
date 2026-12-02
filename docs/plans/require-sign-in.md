# Plan: Require Sign-In to Create Tickets and Reply

Implements [the spec](../specs/require-sign-in.md) and [ADR-018](../decisions/018-require-sign-in.md).
No migration is needed.

## Tasks

1. **API.** Require a session at the start of `POST /api/tickets` and
   `POST /api/tickets/:id/replies`, before any repository call. Remove the `PUBLIC`-only signed-out
   branch from ticket creation and the `401` response schema gap on the reply route.
   - Verify: route tests for both endpoints without a session (`401`, repository not called) and the
     existing signed-in tests; signed-out read tests still pass.
2. **Return-path helper.** Add `signInHref(path)` and `safeReturnPath(value)` in `apps/web/src/auth/`.
   - Verify: unit tests for accepted and rejected paths.
3. **Web gating.** `App.tsx` shows loading, a sign-in panel, or the form on `/new`, and returns to
   `next` after sign-in. `TicketReplies` shows a sign-in panel for signed-out visitors. `TicketForm`
   drops its signed-out branches. The gateway copy is updated.
   - Verify: component tests for each state.
4. **Docs.** Mark the superseded parts of ADR-001, ADR-004, ADR-008, and ADR-017; update the
   `ticket-creation` and `ticket-replies` specs, `README.md`, and `AGENTS.md`.
5. **Verification.** Run every gate in `AGENTS.md`.

## Risks

- **Brief sign-in prompt for signed-in users** while the session loads on a ticket page. The reply
  area appears only after replies load, which normally finishes after the session check.
- **Unknown signed-out API callers.** The smoke script does not create tickets or replies.
