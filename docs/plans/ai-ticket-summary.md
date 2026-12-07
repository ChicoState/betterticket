# Implementation Plan: AI Ticket Summary and Suggested Solutions

## Architecture Decisions

- Add a small `AiAnalysisProvider` interface with an optional HTTP implementation; avoid a paid SDK dependency.
- Persist validated analysis and per-user feedback in PostgreSQL so detail pages are stable and technicians can review feedback.
- Generate after ticket insertion and isolate provider errors from ticket creation.
- Reuse `canAccessTicket` for every analysis read and feedback mutation.

## Task List

### Phase 1: Contract and persistence

- [x] Define the feature contract and plan.
- [x] Add analysis/feedback tables, migration, repository interfaces, and validation tests.
- [x] Add provider abstraction, environment configuration, strict output validation, and failure/timeout tests.

### Checkpoint: Backend foundation

- [x] API typecheck and focused provider/repository tests pass.
- [x] Migration is additive and does not alter existing ticket rows or status rules.

### Phase 2: API vertical slice

- [x] Wire best-effort generation into ticket creation.
- [x] Add authorized analysis retrieval and authenticated feedback endpoints.
- [x] Add route tests for unauthorized access, technician access, provider failure, feedback, and no auto-resolution.

### Phase 3: User and technician experience

- [x] Add frontend API parsing and the ticket-detail analysis panel.
- [x] Add helpful/not-helpful controls and technician-visible feedback totals.
- [x] Add unavailable and error states without hiding the original ticket or replies.
- [x] Add component tests and styling.

### Checkpoint: Complete

- [x] Formatting, lint, typecheck, focused tests, and production build pass.
- [ ] Review confirms no secrets, generated artifacts, database backups, or unrelated files changed.

## Risks and Mitigations

| Risk                                      | Impact                           | Mitigation                                                                        |
| ----------------------------------------- | -------------------------------- | --------------------------------------------------------------------------------- |
| Provider is unavailable or slow           | Ticket creation could be delayed | Persist first, use a bounded timeout, and make generation best-effort             |
| Model returns unsafe/incomplete structure | Misleading UI                    | Validate every field, bound sizes, and reject invalid payloads                    |
| Private ticket data leaks                 | High                             | Authorize analysis and feedback with the existing ticket access policy            |
| AI suggests a false resolution            | Medium                           | Use hypothesis language, show a disclaimer, and never change status automatically |

## Verification

- Focused API and frontend tests with mocked providers/fetch responses.
- `git diff --check`, formatting, lint, typecheck, and build through the pinned toolchain.
