# Implementation Plan: Recently Popular Tickets

1. Add a nullable timestamp to ticket votes through an additive migration. Update vote writes to timestamp only new or changed selections.
2. Extend the ticket list contract and PostgreSQL query with `sort=popular`: visibility and search filtering, positive 7-day net score, deterministic order, then the existing 100-ticket limit. Keep `match=any` sorting semantics.
3. Add All Tickets and Popular tabs to `/tickets`, preserving the current sort control, search query, URL state, and accessibility.
4. Cover recent and legacy votes, score boundaries, access, search, limit, API validation, tab switching, URL restoration, and empty states in existing test suites. Run pinned-toolchain quality gates and `git diff --check`.
