# Implementation Plan: Reply Author Attribution

## Architecture Decisions

- Persist a nullable, session-derived reply creator and expose only the creator's display name.
- Preserve public signed-out posting and show `Anonymous` for missing, historical, or deleted users.
- Extend both reply responses and owner-update solution details so attribution follows rendered text.

## Task List

- [x] Add reply attribution persistence, migration, contracts, and repository joins.
  - Acceptance: existing rows remain valid; account deletion preserves replies and clears attribution.
- [x] Pass session identity through reply creation and expose only nullable `createdByName`.
  - Acceptance: signed-in replies are attributed; signed-out replies are anonymous; spoofed fields fail validation.
- [x] Render author labels on ticket replies and owner-update solutions.
  - Acceptance: comments and solutions show a name or `Anonymous`, including immediately after posting.
- [x] Add API, database, and component coverage and run all repository quality gates.
