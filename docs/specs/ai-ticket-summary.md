# Spec: AI Ticket Summary and Suggested Solutions

## Objective

When a ticket is created, BetterTicket may generate a server-side AI analysis containing a concise summary, a likely category, possible causes, numbered troubleshooting steps, possible solutions, and a clear explanation of when technician help is needed. The analysis is guidance only: it distinguishes reported facts from hypotheses, preserves the ticket and replies, and never changes ticket status or creates a reply automatically.

Users who can view a ticket can read its analysis. Authenticated users can record whether it helped. Technicians can see the same analysis and aggregate feedback while continuing to use their own judgment.

## Tech Stack and Boundaries

- TypeScript, Fastify, Drizzle, PostgreSQL, React, and Vite already used by BetterTicket.
- No new AI SDK is required. The API uses a small provider interface and an optional OpenAI-compatible HTTP adapter.
- Credentials are read only from server environment variables. The frontend never receives provider configuration.
- The analysis endpoint applies the existing ticket visibility authorization rule.

## API Contract

- `POST /api/tickets` persists the ticket first, then attempts best-effort analysis generation. Provider errors and invalid responses produce an unavailable analysis without failing ticket creation.
- `GET /api/tickets/:id/ai-analysis` returns `AVAILABLE` with validated analysis content or `UNAVAILABLE` with no content. It returns the same not-found response as the ticket when the viewer is unauthorized.
- `POST /api/tickets/:id/ai-analysis/feedback` requires an authenticated user who can access the ticket and accepts `{ "helped": boolean }`. One feedback value per user/ticket is upserted.
- Responses contain only validated, bounded strings and arrays. They do not contain prompts, provider errors, API keys, or raw provider payloads.

## Analysis Model

The generated content contains:

- `summary`: short plain-language summary of reported facts.
- `category`: likely category based on the ticket, marked as likely rather than certain.
- `possibleCauses`: hypotheses, not confirmed diagnoses.
- `troubleshootingSteps`: ordered, actionable, low-risk checks.
- `possibleSolutions`: candidate remedies, never guarantees.
- `technicianAssistanceReason`: when escalation is appropriate.

## Testing Strategy

- Unit-test provider parsing and validation for valid, incomplete, malformed, and oversized responses.
- Unit-test provider timeout/failure behavior and unavailable configuration.
- API-test access control, best-effort generation, analysis retrieval, feedback upsert, technician visibility, and the absence of automatic status changes.
- Component-test the detail page's available, unavailable, feedback, and technician-facing states with mocked HTTP responses.

## Commands

```sh
docker compose --profile tools run --rm toolchain pnpm format:check
docker compose --profile tools run --rm toolchain pnpm lint
docker compose --profile tools run --rm toolchain pnpm typecheck
docker compose --profile tools run --rm toolchain pnpm test
docker compose --profile tools run --rm toolchain pnpm build
```

## Success Criteria

- A configured provider can produce validated analysis without exposing credentials.
- An unavailable or failing provider never blocks ticket creation and is represented clearly in the UI.
- Authorized users and technicians can read the same analysis; unauthorized users cannot.
- Authenticated users can submit helpful/not-helpful feedback, visible as aggregate feedback to technicians.
- No API or UI path automatically resolves or closes a ticket from AI output.

## Limitations

- The initial provider adapter supports one OpenAI-compatible chat-completions endpoint and does not require an SDK.
- Analysis is generated from the submitted ticket fields only; later replies do not trigger automatic regeneration in this scope.
- AI output is not a security or operational guarantee and must be reviewed by a technician.
