# Summer overview

## What Summer is

Summer (Hebrew UI: "תמציות", summaries) is a web app where people write, file, search and follow short summaries. It is Hebrew and right to left. People use it to:

- write summaries with rich text, a content type and its custom fields, labels, attachments and an event date;
- keep running summaries ("תמצית רצף"): a series with a date range whose dated entries are sumaroons ("תמציתוניות");
- file summaries in a tree of folders;
- search with a search-box syntax, an advanced query builder and natural-language dates;
- save searches, share them and get alerts (in the app and by e-mail) when new summaries match;
- comment, tag people, follow authors and get notifications;
- export to Excel, Word, a timeline image or Visio, and import from Excel;
- sort summaries brought over from the old Summer into the new folders (the temporary staging page).

The summaries are written by people. There is no AI or LLM code in the client or the server.

TODO(Michal): the handover brief calls this app "SummerAIUI, an AI summaries app", but nothing named SummerAIUI and no AI feature exists on `main` (the branch `feat-aiui` is already merged into `main` and holds only early UI commits). Is there an AI part that lives elsewhere?

This handover covers three parts of the repo:

| Folder | What it is |
| --- | --- |
| `summer-client` | Angular 19 web app (Hebrew, RTL, ng-zorro) |
| `summer-server` | NestJS 11 API on PostgreSQL 17 through Drizzle ORM |
| `summer-mcp` | An MCP server that exposes Summer's API as tools for AI assistants such as Claude |

The repo also has `pilot-feedback-viewer` (see [pilot-feedback-viewer](pilot-feedback-viewer.md)), and `summer-e2e` and `presentation`, which these docs do not cover.

## Architecture

![System context](diagrams/system-context.png)

- The browser loads the Angular client. In development `ng serve` runs it on port 81 and proxies `/api` to the server on port 8080 (`summer-client/proxy.conf.json`). The client and the API are meant to be on the same origin; the server enables no CORS.
- The server is one NestJS process with every route under `/api`. It owns all business rules and talks to PostgreSQL. Attachments are files on local disk.
- Background work runs inside the server process: a mail worker (every 30 seconds) and an hourly trash purge.
- Two external services sit behind adapters with stand-ins today: the capsules service (word lists used in search; `MockCapsuleProvider`) and the identity provider (see [Login](#login)).
- Mail goes out through Microsoft Graph or SMTP, or is only logged (the default).
- `summer-mcp` is a separate Node process that calls the server's REST API with a bearer token.

More detail: [Server architecture](02-server-architecture.md), [Database](03-database.md), [Client architecture](04-client-architecture.md), [API contract](05-api-contract.md), [Mail and background jobs](06-mail-and-background-jobs.md), [summer-mcp](07-summer-mcp.md).

## Tech stack

| Part | Stack |
| --- | --- |
| Client | Angular 19.2 (standalone components, signals, zone.js), ng-zorro-antd 19 (Ant Design), Quill 2 (ngx-quill) for rich text, Tiptap 3 (Pouch editor only), date-fns, DOMPurify, SheetJS, html2canvas, fflate. Karma + Jasmine tests |
| Server | NestJS 11.2 on Express, Drizzle ORM 0.45 with `pg`, PostgreSQL 17, zod 4 for validation, nodemailer, `docx`, SheetJS, sanitize-html 2.17.5 (pinned), multer. Jest tests |
| MCP | `@modelcontextprotocol/sdk` 1.32, zod, plain `fetch` |
| Runtime | Node 20.12 or newer (`engines` in each package) |
| Dev database | `embedded-postgres` (PostgreSQL 17 binaries from npm), no Docker needed |

SheetJS (`xlsx`) is installed from the `cdn.sheetjs.com` tarball URL in both client and server, not from the npm registry. A machine that can only reach an internal npm mirror needs that tarball made available another way.

## Repository layout

![Repository layout](diagrams/repo-layout.png)

| Path | What is in it |
| --- | --- |
| `summer-client/src/app/core` | Shell layout and side nav, config, HTTP interceptors, preferences, storage, status pages, monitoring |
| `summer-client/src/app/features` | One folder per feature: hierarchy (home), summaries, running, notifications, profile, staging, pouch, pilot-feedback |
| `summer-client/src/app/shared` | API services, models (API types), reusable components, pipes, search utils, tour, keyboard layer, easter eggs |
| `summer-client/src/app/routes` | Route definitions |
| `summer-client/src/environments`, `public/env-config.js` | Build-time and runtime configuration |
| `summer-server/src/<feature>` | One NestJS module per feature (summaries, folders, queries, notifications, users, pouch, ...) |
| `summer-server/src/database` | Drizzle schema, DB client and transaction service, migrate/seed CLIs and seed data |
| `summer-server/drizzle` | SQL migrations (31, `0000` to `0030`) |
| `summer-server/mail` | Mail HTML templates and logo |
| `summer-server/test` | e2e tests against an embedded PostgreSQL |
| `summer-server/scripts` | Dev database and load-test start scripts |
| `summer-mcp/src` | MCP server and its tools |
| `docs/hierarchy-api.md` | Earlier notes on the folder API (partly out of date, see [Folders](features/folders.md)) |
| `Summer_Server_Implementation_Handoff.docx` | The design handoff the server was built from (2026-10-24) |

## Install, run, build, test

You need Node 20.12 or newer. Run each part from its own folder.

Server:

```
cd summer-server
npm install
cp .env.example .env     # see "Configuration"; .env is already committed, see the gotcha below
npm run db               # starts an embedded PostgreSQL 17 on port 5433, data in .data/pg (leave it running)
npm run db:migrate       # or set DB_MIGRATE_ON_START=true
npm run db:seed          # wipes every table and loads dev fixtures (refused in production)
npm run start:dev        # http://localhost:8080/api, watch mode
```

Client:

```
cd summer-client
npm install
npm start                # ng serve on http://localhost:81, proxies /api to :8080
npm run build            # production build into dist/summer-client
npm run test:ci          # unit tests once, headless Chrome
```

MCP: see [summer-mcp](07-summer-mcp.md).

Other server scripts: `npm run build` and `npm start` (`node dist/main.js`), `npm run db:generate` (new migration from schema changes), `npm run db:seed:load` and `npm run start:load` (a `summer_load` database with about 4000 random summaries), `npm run files:clean` (removes upload folders of deleted summaries), `npm run feedback:export`, `npm run mail:test`, `npm run typecheck`.

Server tests: `npx jest src` runs the unit tests; `npm test` runs unit and e2e tests. Jest's global setup starts a throwaway embedded PostgreSQL on port 5434 even for unit-only runs. The project's `CLAUDE.md` asks that changes be checked with `npx tsc --noEmit` and `npx ng build`.

TODO(Michal): several server e2e tests call endpoints that no longer exist (for example `POST /notifications`, `GET /notifications/settings`) or expect old behaviour (a summary in one folder only). Do the e2e tests pass on `main`?

Ports used in development:

| Port | What |
| --- | --- |
| 81 | Client dev server |
| 8080 | summer-server |
| 5433 | Dev PostgreSQL (`npm run db`) |
| 5434 | Test PostgreSQL (Jest) |
| 8090 | summer-mcp (HTTP) |
| 4321 | pilot-feedback-viewer |

## Configuration

### Server

The server reads environment variables, loaded from `summer-server/.env` by `dotenv`, and validates them with zod at startup (`summer-server/src/config/app-config.ts`). Invalid values stop the server with a list of problems. `summer-server/.env.example` has dev defaults.

| Variable | Default | What it does |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `test` or `production`. Production refuses seeding, the dev-only staging demo reset and the dev sign-in |
| `PORT` | `8080` | HTTP port |
| `DATABASE_URL` | required | PostgreSQL connection string |
| `DB_POOL_MAX` | `10` | Connection pool size |
| `DB_MIGRATE_ON_START` | `false` | Run migrations at startup |
| `APP_TIMEZONE` | `Asia/Jerusalem` | Time zone for event dates, date filters, the digest hour and milestones |
| `APP_URL` | `http://localhost:81` | The client's address, for links in e-mails |
| `UPLOAD_DIR` | `.data/uploads` | Where attachments are stored |
| `MAX_FILE_MB` | `50` | Largest attachment |
| `MAX_FILES_PER_SUMMARY` | `20` | Most files in one upload request |
| `EXPORT_MAX` | `5000` | Most summaries in an Excel or Word export |
| `IMPORT_MAX_ROWS` | `2000` | Most rows in an Excel import |
| `MAIL_TRANSPORT` | `log` | `log` (write to the log), `smtp` or `graph` (Microsoft Graph) |
| `MAIL_FROM` | `Summer <summer@localhost>` | Sender; with `graph` its address is the sending mailbox |
| `SMTP_URL` | none | Required for `smtp` (may hold credentials) |
| `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET` | none | Required for `graph` (the secret is a secret) |
| `MAIL_REDIRECT_TO` | none | Send every mail to this address instead (for testing) |
| `MAIL_PREVIEW_DIR` | empty | With `log`, also write each mail as an HTML file here |
| `MAIL_POLL_SECONDS` | `30` | Mail worker interval; `0` turns it off |
| `DIGEST_HOUR` | `8` | Local hour after which the daily digest goes out |
| `AUTH_PROVIDER`, `DEV_TOKEN_SECRET`, `DEV_LOGIN_USER`, `AUTH_CACHE_TTL_SECONDS` | see `.env.example` | See [Login](#login) |
| `PERMISSION_ADMIN_GROUPS` | empty | See [Permissions](#permissions) |

Scripts outside the app also read `LOAD_DATABASE_URL` (load-test database), `DEV_DB_DIR` (embedded PostgreSQL data folder, default `.data/pg`) and `TEST_DB_PORT` (default `5434`).

Gotcha: `summer-server/.env` and `summer-mcp/.env` are committed to git (commits 21965d6 and f8cd413). The server's `.env` holds non-empty values for secret-type variables. Treat those values as exposed: rotate anything real and keep real secrets out of git.

TODO(Michal): `summer-server/.env` and `summer-mcp/.env` are tracked in git, including values for `DEV_TOKEN_SECRET` and `SMTP_URL`. Were these ever real credentials, and should the files be untracked?

Gotcha: `.env` also has `ACCESS_INHERIT_COLLECTION_PERMISSIONS`, which no code reads any more.

### Client

Build-time settings are in `summer-client/src/environments/environment.base.ts` (with `environment.ts` for production and `environment.development.ts` for `ng serve`):

| Key | What it does |
| --- | --- |
| `usersMail` | Address offered as `mailto:` on error pages |
| `helpdeskUrl`, `suggestionsUrl` | Links in the helpdesk dialog; empty disables the button |
| `summariesTableFields` | Columns of the table view |
| `summariesLimit` | Page size (20) |
| `avatarUrl` | Template for avatar images, with `{username}` |
| `userMonitoring` | URL that receives user-action events (fire and forget); empty turns it off |
| `maxToExport` | Most summaries in a client-side export (500) |
| `features.pouch` | Pouch personal Word formats. Off in production, on in development |
| `features.feedback` | Pilot feedback button and recording. On by default |

At runtime, `public/env-config.js` sets `window._env_`, and `core/config/app-config.ts` merges it over the build-time values (feature flags one by one). The file's comment says it is overwritten by `env.sh` when the container starts, so one build can serve every environment.

TODO(Michal): `env-config.js` refers to an `env.sh` run at container start, but there is no `env.sh`, Dockerfile or container config in the repo. Where do they live?

The production `avatarUrl` and `userMonitoring` values point at placeholder `example-university.edu` hosts; real values are expected through `env-config.js`.

## Deployment

The repo has no Dockerfile, OpenShift or Kubernetes manifests and no CI configuration. What the code expects:

- Client: `npm run build` in `summer-client`, then serve `dist/summer-client/browser` as static files with `/api` routed to the server on the same origin, and `env-config.js` written per environment.
- Server: `npm run build`, then `node dist/main.js`. The `drizzle/` and `mail/` folders must sit next to `dist/`, because migrations and mail templates are found relative to the compiled code. `UPLOAD_DIR` must be persistent storage. Run migrations with `DB_MIGRATE_ON_START=true` or `npm run db:migrate` (which uses ts-node and needs the dev dependencies).
- The server sets Express `trust proxy` to loopback, expecting a reverse proxy on the same host.
- The mail worker is safe to run in several instances; the hourly trash purge has no lock but its deletes are idempotent.

TODO(Michal): how and where are summer-client and summer-server deployed (OpenShift project, routes, images, database)? Nothing in the repo says.

## How data flows

![Data flow](diagrams/data-flow.png)

1. The client calls the server's REST API under `/api` with a bearer token. Lists, search and the folder tree are read live; nothing is cached on the server except identity data and the capsules list.
2. A save (create, edit, comment, sumaroon, folder change) runs in one database transaction. The same transaction writes the notifications it causes (tag, comment, mention, followed author, matching saved-search alert). Each notification row also marks whether it should be e-mailed.
3. After commit, the mail worker picks up flagged notifications every 30 seconds, re-checks that the recipient may still see the summary, and sends immediate mails and, once a day, digests.
4. The client's notification bell and page read the notifications when the tab becomes visible. There is no polling or push.
5. Attachments are written to `UPLOAD_DIR` inside the save transaction and deleted again if it rolls back.
6. Exports are built on the server (Excel, Word, Pouch Word) or in the browser (timeline image, Visio).
7. summer-mcp turns tool calls into the same REST calls.

## Login

To be filled in by Michal.

## Permissions

To be filled in by Michal.
