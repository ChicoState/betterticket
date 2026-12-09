# Spec: Ticket Update Panel

> Status: **Approved** 2026-12-01 (ADR-016 accepted).

## Objective

Give signed-in ticket owners a compact update panel above the ticket queue. The panel lists their
active tickets and lets them expand one to see new suggested solutions, a status-change summary,
and the number of new comments without changing the existing notification bell.

## Assumptions

1. The signed-in landing page remains `/tickets`; `/` remains the account gateway.
2. Active means `OPEN`, `UNDER_REVIEW`, `IN_PROGRESS`, or `RESOLVED`. A resolved ticket remains
   active until its owner confirms it as `COMPLETED`; completed tickets are omitted.
3. Reply authorship follows ADR-017. A reply authored by the signed-in ticket owner is not update
   activity for that owner, whether it is a `COMMENT` or `SOLUTION`. Anonymous and historical replies
   remain activity because their author cannot be established. The panel does not expose comment
   authors in its aggregate counts.
4. Panel read state is independent from notification `readAt`. Reading one surface does not clear
   the other.
5. With no panel read record, ticket creation is the baseline, so existing later activity is new.

## Contract

- `GET /api/ticket-updates?cursor=&limit=` requires a session and returns the caller's active owned
  tickets, including `RESOLVED` tickets but not `COMPLETED` tickets, newest activity first, plus an
  opaque next cursor. The default page size is 20 and the maximum is 50.
- Each summary contains ticket identity, title, status, priority, latest non-owner activity time, new
  non-owner solution and comment counts, and whether a status change is new.
- `GET /api/ticket-updates/:ticketId` requires ownership and returns the full unseen non-owner
  solution messages with nullable `createdByName`, a summary from the first unseen previous status
  to the latest unseen new status, the unseen non-owner comment count, and `seenThrough`, the newest
  returned activity time.
- `POST /api/ticket-updates/:ticketId/read` accepts `{ "seenThrough": "date-time" }`, requires
  ownership, clamps the value to known ticket activity, and advances the caller's marker without
  moving it backward. It returns `204`.
- Authentication failures return `401`. A missing, inactive, or non-owned ticket returns the same
  `404` response. Inputs are validated at the route boundary.

## Persistence

Add `ticket_update_reads` with `user_id`, `ticket_id`, and `seen_through`. Its composite primary
key is `(user_id, ticket_id)` and both foreign keys cascade. Activity is derived from existing
ticket replies and status notifications; no duplicate activity log is introduced.

## UI

- Render **My ticket updates** above the public queue for authenticated users only.
- A collapsed ticket shows its title, reference, current status, priority, latest activity, and
  new-update indicators.
- Its semantic toggle expands inline and lazily loads full new solution text with the creator's
  name or `Anonymous`, one status summary, the comment count, and an **Open ticket** link.
- After details render, mark activity through the returned cutoff as seen. Keep indicators and
  show a non-blocking error if marking fails. A later activity timestamp remains new.
- Include loading, retryable error, no-active-ticket, no-new-update, and load-more states. Refresh
  summaries every 30 seconds and when the window regains focus.
- Preserve keyboard access, heading order, visible focus, and responsive behavior.

## Testing Strategy

- Contract and route tests cover validation, authentication, ownership isolation, active-status
  filtering, grouping, pagination, and stable errors.
- PostgreSQL integration tests cover historical first view, owner-authored replies being ignored,
  anonymous-post ownership, monotonic reads, cascades, ordering, and independence from notification
  read state.
- Client and component tests cover response validation, panel states, expansion, read success and
  failure, polling, pagination, accessibility attributes, and authenticated-only placement.
- Browser verification covers mobile and desktop layout, keyboard interaction, network requests,
  and a clean console.

## Boundaries

- Always: resolve the owner from the server session, use parameterized Drizzle queries, bound list
  and detail results, and render user text through React.
- Ask first: changing the ADR-017 attribution policy, merging panel and bell read state, or adding email/push.
- Never: accept a user ID from the browser, reveal private ownership, or expose another user's
  updates through error differences.

## Success Criteria

- A signed-in owner sees every active owned ticket in the panel and no ticket owned by another
  user.
- Expanding a ticket shows the agreed grouped update details and clears only that ticket's panel
  indicators through the displayed cutoff.
- The public queue and existing notification bell retain their current behavior.
- All repository quality, migration, coverage, build, and smoke checks pass.
