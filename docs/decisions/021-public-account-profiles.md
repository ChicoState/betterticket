# ADR-021: Publish Opted-In Account Profile Details

## Status

Accepted

## Date

2026-12-07

## Context

Ticket and reply author attribution currently exposes only a display name. Users now need editable profiles and contact cards. Public tickets can be read without an account, while notification email addresses were deliberately private.

## Decision

- Keep notification email independent from profile contact email.
- Expose profile email and phone only after the user explicitly publishes each field. Both default to unpublished. Published fields, display name, avatar, and about me are available to public-ticket visitors, including signed-out visitors.
- Add an author profile summary to attributed ticket, reply, and owner-update responses without exposing account IDs, usernames, or unpublished contact values. Preserve existing author-name fields for compatibility.
- Preserve anonymous ticket attribution: the public author profile is null even though the private owner relationship remains.
- Keep avatar objects in private S3-compatible storage and serve only active, transformed pictures through an API route with opaque public identifiers.

## Consequences

This supersedes the absolute prohibition on exposing another user's email in the notification-settings spec only for independently entered, explicitly published profile email. It extends ADR-005 and ADR-017 with an author summary while retaining their anonymous and private-identifier rules. Profile changes update past attributed content because responses join the current account record.
