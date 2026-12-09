# ADR-014: Optional server-side provider for ticket analysis

## Status

Accepted

## Date

2026-11-18

## Context

BetterTicket needs AI-generated ticket guidance, but the repository has no AI SDK or provider configuration. Ticket creation must remain reliable when credentials are absent, the provider fails, or its response cannot be trusted. Ticket visibility and technician status rules already exist and must continue to govern access and resolution.

## Decision

Introduce a narrow server-side provider interface and an optional OpenAI-compatible HTTP adapter. The API persists a ticket before attempting analysis, validates the provider's structured JSON response, and stores an unavailable state when configuration, transport, timeout, or validation fails. Analysis is returned only after the existing ticket access check. Feedback is stored separately per authenticated user and ticket.

## Alternatives Considered

### Add an AI vendor SDK

Rejected for the first implementation because it adds a paid/provider-specific dependency without an existing integration or requirement for vendor-specific features.

### Call the provider from the browser

Rejected because it would expose credentials, bypass server authorization, and make output validation inconsistent.

### Store analysis in replies

Rejected because AI output is not a technician-authored reply and must not participate in solution endorsement or status transitions.

## Consequences

- Local development works without AI credentials and clearly shows an unavailable state.
- A provider can be replaced or mocked without changing route or UI code.
- Analysis generation is best-effort and currently runs only at ticket creation.
- Production must configure and monitor the provider separately; AI output remains advisory and requires technician judgment.
