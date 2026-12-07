# Plan: Account Profiles

1. Add nullable profile and avatar metadata to `users` with a versioned migration. Add a profile repository and public-author projection that filters contact fields at the database boundary.
2. Add session-owned profile text and avatar routes. Validate, transform, upload, rotate, serve, and remove avatar objects through the existing private storage service.
3. Extend ticket, reply, and update-solution contracts and queries additively, preserving anonymous attribution and existing name fields.
4. Build the signed-in editor and shared author card, then use it in every attributed ticket, comment, and solution surface.
5. Test authorization, data filtering, storage lifecycle, response contracts, interactions, and the standard quality gates.
