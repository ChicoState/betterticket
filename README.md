# BetterTicket

BetterTicket is a public ticketing web application. Anyone can browse and read public tickets through a React frontend and Fastify API; creating tickets and replying require an account. It also supports signed-in ticket attachments, authenticated ticket and reply voting, account profiles, a minimal provisioned-user login, technician assignment, technician-managed ticket priority and progress status, ticket status notifications, an active-ticket update panel, per-user notification settings, and suggested solutions that IT technicians can endorse. Ticket data, votes, profile metadata, and attachment metadata are stored in PostgreSQL; images and attachment content are stored in S3-compatible object storage.

## Repository map

| Location                    | Purpose                                                              |
| --------------------------- | -------------------------------------------------------------------- |
| `apps/web`                  | React/Vite tickets, attachments, voting, settings, and tests.        |
| `apps/api`                  | Fastify API, Drizzle schema/migrations, and API/database tests.      |
| `docker/` and `compose.yml` | Pinned Docker toolchain and local PostgreSQL/S3-compatible services. |
| `scripts/smoke.sh`          | Disposable infrastructure smoke test.                                |
| `.github/workflows/`        | Pull-request checks and scheduled CodeQL analysis.                   |
| `.agents/skills/`           | Repository-specific Codex skills.                                    |
| `docs/`                     | Product specs, implementation plans, and architecture decisions.     |
| `infrastructure_plan.md`    | Approved infrastructure decisions and deferred product decisions.    |

## Getting started

1. Install [Git](https://git-scm.com/downloads), [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker Engine with Compose), and a current evergreen browser. Node.js and pnpm run inside Docker; they are not host prerequisites.
2. Clone the repository and create local-only service settings:

   ```sh
   cp .env.example .env
   ```

   The example values are safe local development credentials. Keep real service credentials in the untracked `.env` file or a provider secret manager.

3. Build the pinned Node 24.21.0/pnpm 10.34.5 toolchain and install the lockfile:

   ```sh
   docker compose --profile tools build toolchain
   docker compose --profile tools run --rm toolchain pnpm install --frozen-lockfile
   ```

4. Run local PostgreSQL and S3-compatible object storage. Ports bind only to `localhost`:

   ```sh
   docker compose up --detach postgres object-storage
   ```

5. Apply the versioned PostgreSQL migrations, then start the frontend and API in the pinned toolchain. Vite serves the application at `http://localhost:5173` and proxies `/api` to Fastify on port 3000:

   ```sh
   docker compose --profile tools run --rm toolchain pnpm db:migrate
   docker compose --profile tools run --rm --service-ports toolchain pnpm dev
   ```

6. Run the quality checks in the toolchain container, then the host Docker smoke test. PostgreSQL and object storage must be running because the API suite includes real persistence and object-storage tests:

   ```sh
   docker compose --profile tools run --rm toolchain pnpm format:check
   docker compose --profile tools run --rm toolchain pnpm lint
   docker compose --profile tools run --rm toolchain pnpm typecheck
   docker compose --profile tools run --rm toolchain pnpm test
   docker compose --profile tools run --rm toolchain pnpm coverage
   docker compose --profile tools run --rm toolchain pnpm build
   bash scripts/smoke.sh
   ```

7. Stop the long-lived local services when finished:

   ```sh
   docker compose down
   ```

   To discard their local data as well, use `docker compose down --volumes`.

## Ticket creation baseline

Signed-in users can submit a title, issue description, setup details, and optional additional information; signed-out visitors see a sign-in prompt at `/new`, and `POST /api/tickets` returns `401` without a session. `POST /api/tickets` validates the request, rejects unknown fields, and stores the ticket with a generated UUID, `OPEN` status, and timestamps. See [the feature spec](docs/specs/ticket-creation.md) and [ADR-001](docs/decisions/001-anonymous-ticket-creation.md) and [ADR-018](docs/decisions/018-require-sign-in.md) for scope and rationale.

## Ticket attachments

Signed-in users can add as many as five screenshots or other supported files while creating a ticket by choosing files or dropping them below the visibility control. The server accepts PNG, JPEG, WebP, GIF, PDF, UTF-8 text/log, DOCX, XLSX, and PPTX files; each file is limited to 10 MiB and all files together to 25 MiB. Attachment content is inspected instead of trusting the browser-provided MIME type, and macro-enabled Office documents are rejected. The ticket and all attachment metadata are created atomically; uploaded objects are removed if persistence fails.

Attachments inherit the ticket's visibility. Images are previewed on the ticket page, while every attachment has an authenticated download route protected by the same ticket-access check. See [the attachment spec](docs/specs/ticket-attachments.md), [implementation plan](docs/plans/ticket-attachments.md), and [ADR-014](docs/decisions/014-ticket-attachment-storage-and-access.md).

## Ticket viewer baseline

The ticket list is at `/tickets` and needs no account, each ticket opens at `/tickets/:id`, and the ticket form lives at `/new`. `GET /api/tickets` returns the 100 most recently created tickets as `{ "tickets": [...] }`, and `GET /api/tickets/:id` returns one ticket or a `404`. Signed-out visitors can read public tickets; other visibility settings limit access. See [the feature spec](docs/specs/ticket-viewer.md) and [ADR-002](docs/decisions/002-anonymous-ticket-viewing.md) for scope and rationale.

## Ticket history

Signed-in users can open **Ticket history** from their account menu to review their own submitted
tickets. `GET /api/tickets/history` requires the current session and returns up to 100 tickets
created by that session user, ordered newest first. The API derives ownership from the session;
no user ID is accepted from the browser. Each history entry links to the existing ticket detail
page. See [the ticket history spec](docs/specs/ticket-history.md).

## Ticket search

On either the **All Tickets** or **Popular** tab, use the **Status** menu to choose **Open tickets** for open, under-review and in-progress issues, or
**Closed tickets** for resolved and completed issues. **All tickets** clears the filter.
Switching tabs preserves the filter and search text. The page URL records all three selections. For example,
`GET /api/tickets?status=closed&q=printer&sort=votes` searches accessible closed tickets.
Closing replies alone does not resolve an issue.

The ticket list at `/tickets` has a search form, and the new-ticket form at `/new` has an "Already solved?" sidebar that shows tickets similar to the title being typed and lets visitors search without leaving the form. `GET /api/tickets` accepts optional `q` (up to 200 characters), `match` (`all` or `any`), and `limit` (1–100) query parameters. A search matches words, ignoring case, punctuation, and small misspellings (through the `pg_trgm` extension enabled by a migration), in a ticket's title, description, setup, additional information, and reply bodies; `match=all` requires every word, and `match=any` returns similar tickets ranked by how many words they share. Search only returns tickets the viewer could already see. See [the feature spec](docs/specs/ticket-search.md) and [ADR-015](docs/decisions/015-ticket-search.md).

The `/tickets` page has **All Tickets** and **Popular** tabs. All Tickets keeps the existing sort choices. Popular shows tickets with a positive net score from votes cast or changed in the last 7 days, highest score first. Open `/tickets?view=popular` to share the view. `GET /api/tickets?sort=popular` provides the same ranking, subject to visibility and search filters. Votes from before this feature have no change timestamp and do not count until changed. See [the voting spec](docs/specs/reply-voting.md).

## Ticket progress

Ticket detail pages show the current public status, a five-stage progress timeline, and the ticket's last-updated time. New tickets start `OPEN` and the approved lifecycle is `OPEN` → `UNDER_REVIEW` → `IN_PROGRESS` → `RESOLVED` → `COMPLETED`. Authenticated users with the existing `TECHNICIAN` role can move any ticket one adjacent stage forward or back through `PATCH /api/tickets/:ticketId/status` with `{"status":"UNDER_REVIEW"}`; a completed ticket cannot be moved back ([ADR-021](docs/decisions/021-technician-step-back.md)). Regular users and anonymous visitors cannot change status, and technicians stop at `RESOLVED`; `COMPLETED` is reserved for the ticket owner's confirmation in a later issue #8 slice. See [the feature spec](docs/specs/ticket-progress.md), [ADR-007](docs/decisions/007-technician-status-updates.md), and [ADR-010](docs/decisions/010-technician-status-updates-and-owner-notifications.md).

## Ticket priority

Ticket creators choose `LOW`, `MEDIUM`, or `HIGH` priority, defaulting to `MEDIUM`. Priority is shown on ticket lists and detail pages, and `GET /api/tickets?sort=priority` orders current values from high to low. Signed-in technicians can change the same priority after creation from the ticket detail page or through `PATCH /api/tickets/:ticketId/priority` with `{"priority":"HIGH"}`. Regular users and anonymous visitors can see priority but cannot change it. A changed priority refreshes the ticket's last-updated time, while selecting the current value is a no-op. See [the feature spec](docs/specs/ticket-priority.md), [ADR-009](docs/decisions/009-ticket-priority.md), and [ADR-019](docs/decisions/019-technician-managed-ticket-priority.md).

## Ticket status notifications

Each technician status change notifies the signed-in user who created the ticket, including anonymous posts, whose notifications stay private. Changing a ticket's assignee notifies the newly assigned technician and the technician it was taken from, except whoever made the change; these are in-app only ([ADR-022](docs/decisions/022-assignment-notifications.md)). Signed-in users see a notification button in the header with an unread count. The browser polls `GET /api/notifications` every 30 seconds and when the window regains focus, and opening the pane calls `POST /api/notifications/read`. See [the feature spec](docs/specs/ticket-status-notifications.md) and [ADR-010](docs/decisions/010-technician-status-updates-and-owner-notifications.md).

## My ticket updates

Signed-in users see **My ticket updates** above the `/tickets` queue. It lists their `OPEN`,
`UNDER_REVIEW`, `IN_PROGRESS`, and `RESOLVED` tickets until they are marked `COMPLETED`, and
summarizes unseen suggested solutions, comments, and status changes. Expanding a ticket shows the
new solution text and marks only that ticket's panel activity as seen; the header notification bell
keeps its separate read state. The panel polls every 30 seconds and when the window regains focus.
See [the feature spec](docs/specs/ticket-update-panel.md) and
[ADR-016](docs/decisions/016-owner-ticket-update-panel.md).

## Notification settings

Signed-in users can open **Settings** from the account menu (`/settings`) to save an email address, turn email updates on or off, and choose which status changes (Under review, In progress, Resolved) should send an email. Email is opt-in, and in-app notifications stay on either way. The page uses `GET`/`PUT /api/settings/notifications`, which are scoped to the session user. Email delivery is not active yet; see [the settings spec](docs/specs/notification-settings.md) and [ADR-011](docs/decisions/011-notification-settings-and-email-preferences.md).

## Account profiles

Signed-in users can open **Edit profile** from the account menu (`/profile`) to change their display name, about me, profile picture, and contact email and phone. Contact fields are separate from notification settings and stay private unless individually published. Published contact details, the bio, and the picture appear in author cards on attributed tickets, comments, and suggested solutions, including public pages. Anonymous posts never expose the owner's profile. Profile pictures are resized and served through the API from private object storage. See [the profile spec](docs/specs/account-profiles.md) and [ADR-021](docs/decisions/021-public-account-profiles.md).

## Ticket replies baseline

Each ticket page shows its replies, oldest first, to anyone who can view the ticket. Signed-in users get a form for adding one; signed-out visitors get a sign-in link that returns to the ticket. `GET /api/tickets/:id/replies` returns the ticket's 200 most recent replies as `{ "replies": [...] }`, and `POST /api/tickets/:id/replies` stores a `{ "body": "..." }` reply of up to 5,000 characters and returns `401` without a session. Replies show the author's display name; historical signed-out and deleted-account replies display as `Anonymous`. The API derives attribution from the server-side session and exposes no creator ID or username. See [the feature spec](docs/specs/ticket-replies.md), [ADR-017](docs/decisions/017-reply-author-attribution.md), and [ADR-018](docs/decisions/018-require-sign-in.md) for scope and rationale.

## Suggested solutions and endorsements

Each post on a ticket is either a suggested solution or a comment, chosen when it is posted (`POST /api/tickets/:id/replies` accepts an optional `"kind": "SOLUTION" | "COMMENT"`, defaulting to `COMMENT`). The ticket page lists suggested solutions above the discussion, with endorsed solutions first. Signed-in technicians can endorse a solution with optional notes through `PUT /api/tickets/:ticketId/replies/:replyId/endorsement` (`{ "notes"?: string, "markResolved"?: boolean }`) and withdraw their own endorsement with `DELETE` on the same path. Endorsements show the technician's name. `markResolved` moves an `IN_PROGRESS` ticket to `RESOLVED` and notifies its owner in the same transaction. See [the feature spec](docs/specs/solution-endorsements.md) and [ADR-010](docs/decisions/010-suggested-solutions-and-technician-endorsements.md).

## Technician assignment MVP

After applying migrations, provision each account interactively from the pinned toolchain:

```sh
docker compose --profile tools run --rm toolchain pnpm user:create
```

The command requests a name, username, password, and either the `USER` or `TECHNICIAN` role. It hashes the password and never accepts credentials as command-line arguments. Do not commit provisioned credentials.

`POST /api/sessions` logs a user in and sets an HttpOnly session cookie; `DELETE /api/sessions/current` logs the user out. An authenticated technician can call `PATCH /api/tickets/:ticketId/assignment` with `{"assignedTechnicianId":"<technician UUID>"}` to assign or reassign a ticket, or with `{"assignedTechnicianId":null}` to unassign it. The selected user must also be a technician, and assignment never changes ticket status.

In the web app, every ticket shows who it is assigned to, both in the list and on its detail page. A signed-in technician can change the assignee from the ticket detail page, either by choosing any IT team member or with "Assign to me". The page gets the list of technicians from `GET /api/technicians`, which only technicians can call and which returns just each technician's id and name. Ticket responses include `assignedTechnicianName`. See [the assignment UI spec](docs/specs/ticket-assignment-ui.md) and [ADR-020](docs/decisions/020-ticket-assignment-ui.md).

See [the technician-assignment spec](docs/specs/technician-assignment.md) and [ADR-003](docs/decisions/003-session-authentication-and-technician-assignment.md) for the complete MVP scope and security decisions.

## Example data

For local testing, load a small example dataset (users, tickets in every status, replies, endorsed solutions, and
notifications) after applying migrations:

```sh
docker compose --profile tools run --rm toolchain pnpm db:example
```

It creates the accounts `alice` and `bob` (`USER`) and `terry` and `tina` (`TECHNICIAN`), all with
the password `password`. The command refuses to run against a database that already has users or
tickets; add `--reset` to delete all existing users, sessions, tickets, replies, and
notifications first. It refuses to run when `NODE_ENV=production`. Never load example data into a
shared or production database.

## IT accounts

An IT account is a user whose stored role is `TECHNICIAN`; the account menu labels it "IT". IT
accounts are managed only from the command line by an operator with database access. The website's
registration form always creates regular `USER` accounts and cannot grant IT access.

To create a new IT account, run the following and enter `TECHNICIAN` when prompted for the role:

```sh
docker compose --profile tools run --rm toolchain pnpm user:create
```

To upgrade an existing account (for example, one created through the website) to IT, or to return
an IT account to a regular account, run the following and enter the username and either
`TECHNICIAN` or `USER`:

```sh
docker compose --profile tools run --rm toolchain pnpm user:set-role
```

Both commands are interactive and require applied migrations. A role change applies on the user's
next request without signing them out. IT-only API routes use the shared `requireTechnician` guard.
See [the IT accounts spec](docs/specs/it-accounts.md) and [ADR-006](docs/decisions/006-it-account-designation.md).

## Public registration and login

The homepage (`/`) lets a visitor sign in, create a regular-user account, or browse `/tickets`
without signing in. Sign-in links elsewhere carry a `next` path; after signing in, the visitor
returns there when it is a same-origin path, and to `/tickets` otherwise. `POST /api/users` creates only `USER` accounts; it never accepts a role from the
browser. Technician (IT) accounts are created with `pnpm user:create` or promoted with `pnpm user:set-role`. New accounts return to
the login form rather than creating a session automatically. See [the feature spec](docs/specs/public-registration-and-login.md) and [ADR-004](docs/decisions/004-public-regular-user-registration.md).

## Tooling and CI

The pnpm workspace contains React/Vite and Fastify packages. Drizzle schema files are the database source of truth, and generated SQL migrations are committed under `apps/api/drizzle`.

Pull requests run locked installation, formatting, linting, type checking, migrations against PostgreSQL, unit/component/integration tests, coverage, application builds, Compose validation, the infrastructure smoke test, and Gitleaks. CodeQL runs weekly and on manual dispatch. Dependabot tracks npm, Docker, and GitHub Actions updates. Playwright, Trivy scanning, deployment, and release workflows remain deferred.

Docker image tags are deliberately pinned. Dependabot proposes updates; review and test them before merging.

## GitHub setup still required

Before enabling a release workflow, select the static host, API container host, registry, PostgreSQL provider, object-storage provider, and release owner. Then configure protected `staging` and `production` environments and the named secrets/variables listed in `infrastructure_plan.md`—including `API_CONTAINER_REGISTRY_TOKEN`, `API_DEPLOY_TOKEN`, `FRONTEND_DEPLOY_TOKEN`, `DATABASE_URL`, object-storage settings, and `AUTH_SECRET`. No release workflow is present yet because these providers have not been selected.

## Ticket and reply voting

Signed-in users and technicians can upvote or downvote directly from each card in the Tickets list or from the bottom of a ticket detail page, and vote independently on replies. Both controls use thumbs-up and thumbs-down icons. Each account has one vote per ticket and one per reply; select the same direction to remove it or the other direction to switch. Visitors can see totals and sign in to vote. The API checks the session on every vote request.

Apply migrations through `0020_ai_ticket_analysis_profile_compatibility` with `docker compose --profile tools run --rm toolchain pnpm db:migrate` before starting the updated application.

## Troubleshooting

- If Docker cannot connect, start Docker Desktop and rerun `docker compose config --quiet`.
- If ports 5432 or 8333 are occupied, stop the conflicting local service or change the loopback mapping in `compose.yml`.
- If Docker reports a bind-mount permission issue, grant Docker Desktop access to this repository and rerun the command.
- If tests report that a required database relation or column does not exist, run `docker compose --profile tools run --rm toolchain pnpm db:migrate`.
- If ports 3000 or 5173 are occupied, stop the conflicting application before running the development command.
- If a locked install fails after changing dependencies, regenerate `pnpm-lock.yaml` from the toolchain with `docker compose --profile tools run --rm toolchain pnpm install`, review the diff, then rerun with `--frozen-lockfile`.
