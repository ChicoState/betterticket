# Spec: Account Profiles

## Objective

Signed-in users can customize the identity shown with their attributed tickets, comments, and suggested solutions. Readers can learn about an author from a profile card without revealing private account data.

## Contract

- `/profile` is a signed-in editor for display name, about me, contact email, contact phone, and independent publish controls for email and phone. The notification email, username, role, and password are separate.
- `GET /api/profile` and `PUT /api/profile` read and replace only the session owner's editable text and publication fields. Unknown input fields are rejected. Display names are 1–160 nonblank characters, about me is at most 500 characters, email at most 254 characters, and phone at most 32 characters. Empty optional values become null; a field can be published only when populated.
- `PUT /api/profile/avatar` accepts one PNG, JPEG, or WebP image up to 2 MiB. It resizes to at most 512 × 512 pixels and strips metadata before storage. `DELETE /api/profile/avatar` removes it. Both require a session. `GET /api/avatars/:id` serves only an avatar currently associated with an account, without requiring a session.
- Ticket, reply, and owner-update responses keep `createdByName` and add nullable `createdByProfile` containing the current display name, avatar URL, about me, and only published contact fields. Anonymous and deleted authors have a null profile. No user ID, username, unpublished email, or unpublished phone appears in these responses.
- Ticket lists, details, history, similar-ticket suggestions, and owner-update cards, plus comments and suggested solutions, show an avatar and name. Hover, keyboard focus, and touch activation reveal the same author card. Missing avatars use a default icon.

## Security and Storage

- Profile edits derive the owner solely from the session. Uploads use bounded multipart parsing, detected file type, image decoding, and private S3-compatible storage with opaque keys. The API serves transformed images with safe headers and no-store caching. Replacements rotate the public avatar ID and remove the old object best-effort; failed database writes clean up new objects.
- Publicly published email and phone are visible to signed-out readers of public tickets. Both start unpublished. The editor explains this before publication. About me is public wherever the author is attributed.
- Anonymous ticket posts remain unlinked in all public responses, even if the account has a profile. Notification email preferences are unchanged.

## Verification

- Route and database tests cover ownership, validation, public-field filtering, anonymous attribution, current-name propagation, upload rejection, replacement, deletion, and cleanup.
- Component and browser checks cover editing, loading/error states, avatars, pointer/keyboard/touch card access, and responsive layout.
- Run migration, test, typecheck, lint, formatting, build, and smoke gates from `AGENTS.md`.
