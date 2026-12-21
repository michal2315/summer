# Design decisions

Sources: `summer-server/DECISIONS.md` (codes such as A4, F3, M7 refer to its entries), `Summer_Server_Implementation_Handoff.docx` (the design handoff of 2026-10-24, "the handoff" below, sections as §), `summer-mcp/Summer_MCP_Plan.docx`, `docs/hierarchy-api.md`, code comments and commit messages. Decisions marked (inferred) are read from the code and were not found written down. Every decision has `Status: to review`.

Where `DECISIONS.md` no longer matches the code, the entry says so.

## 1. PostgreSQL as the database

Context: the old Summer ran on MongoDB.

Decision: PostgreSQL is the authoritative database; "don't reopen Mongo vs Postgres" (handoff, "Decisions to carry forward", §16). Version 17 in development (`embedded-postgres`).

Alternatives: MongoDB (rejected).

Consequences: relational schema with foreign keys and triggers; migrations are SQL files.

In the code: `summer-server/src/database`, `summer-server/drizzle`.

Status: to review

## 2. NestJS and Angular, as a modular monolith

Decision: a NestJS and TypeScript backend with an Angular client (handoff intro). One NestJS app split into feature modules, "no microservice split needed" (handoff §9). Controllers validate and delegate, services hold the rules and transactions, repositories hold the SQL (handoff §9).

Consequences: one deployable server; access rules shared as SQL predicates across lists, search, exports and notifications (`summary.access.ts`, `folder.access.ts`).

Status: to review

## 3. Drizzle ORM, SQL migrations, rules in the database

Decision: Drizzle ORM with drizzle-kit migrations. Key rules are also database triggers: published summaries and folders need at least one access entry (deferred constraint triggers), sumaroons must fit their running summary's range (handoff §8 "Integrity invariants"; migrations `0002`, `0004`, `0027`).

Consequences: some rules live in SQL migrations, not TypeScript; read the migrations when a save fails with a constraint error (which the API returns as a generic 400 or 409).

Status: to review

## 4. Keep the old API contract

Context: the client was first built against the old backend's field names.

Decision: the new server answers with the Mongo-era names (`_id`, `creationDate`, `user`) and the old paths (`/summary`, `/folder`, `/summary/user/:id`), not the REST surface the handoff proposed (§9). Source: header of `summer-server/src/common/api-types.ts`.

Consequences: the client did not have to change; odd leftovers such as the ignored `:isMine` segment and the no-op `POST /user/favorite-permission` remain.

Status: to review

## 5. API types copied, not shared (inferred)

Decision: the client (`shared/models/index.ts`) and the server (`common/api-types.ts`) each keep their own copy of the API types. Several other things are kept in step by hand (search syntax, query-tree vocabulary, milestone ids, colours, release versions). See [API contract](05-api-contract.md).

Alternatives: a shared types package (as Postcard does).

Consequences: a change to an endpoint must be made in two places; nothing checks they match.

Status: to review

## 6. zod for validation (inferred)

Decision: controllers take `unknown` and parse with zod schemas (`common/validation.ts`); route ids go through `IdPipe` (non-UUID is a 404). The handoff asked for "runtime DTO validation" and allow-listed sort keys (§14).

Status: to review

## 7. Implicit transactions

Decision: `DatabaseService` keeps the current transaction in `AsyncLocalStorage`, nested calls join it, and side effects wait for `afterCommit`. Writes are transactional (handoff §10). Edits lock the row `FOR UPDATE` and re-check rights (DECISIONS "Concurrency").

Consequences: services compose repositories without passing a transaction around.

Status: to review

## 8. Folders only; no collections

Decision: summaries are organised only by the folder tree. Collections were removed (A4, product decision of 2026-10-31); migration `0013` dropped collection data (L2). The handoff's collection model (§2) is superseded.

Consequences: old collections come back only through the legacy root and the staging page.

Status: to review

## 9. Folders are navigation; a summary can be in many folders

Decision: folders never change who can see a summary (F2). Selecting a folder shows its whole subtree.

Mismatch: F3 and `docs/hierarchy-api.md` say a summary lives in at most one folder. Migration `0016` and the code allow several (`folder_summaries` keyed by summary and folder). F5 says a folder's parent is fixed; migration `0014` and `POST /folder/:id/move` allow moving with a cycle check.

TODO(Michal): `DECISIONS.md` F3 and F5 are out of date. Should they be updated to the current behaviour?

Status: to review

## 10. Sumaroons in their own table

Context: the handoff (H5, §2, §5) proposed one `summaries` table for every kind, with sumaroons as child rows, and said not to copy "the separate sumeroon table".

Decision: migration `0027` moved sumaroons into their own `sumaroons` table; a running summary is a summary with `kind = 'running'` and a date range. (inferred: the reason is not written down)

TODO(Michal): why did sumaroons move to their own table, against the handoff?

Status: to review

## 11. Deleted summaries go to a 30-day trash

Decision: delete sets `deleted_at`; the owner or an editor can restore within 30 days; `TrashPurger` deletes for good every hour after that (commit 575da33, migration `0030`).

Mismatch: L1 says deletion is hard with no restore, and "soft deletion" is still listed as open for product.

Status: to review

## 12. Search in PostgreSQL, no Elasticsearch

Context: the handoff (H3, §11, §12) planned Elasticsearch as a search layer, with PostgreSQL as the authority and an outbox to keep it in step, and deferred semantic search (§16).

Decision: search runs in PostgreSQL with `ILIKE` substring matching on stored plain text, with Hebrew final letters folded; `pg_trgm` was dropped in migration `0010`. Regular expressions run as PostgreSQL regex after `pgRegex` checks them. (inferred: no note says Elasticsearch was dropped)

Consequences: simple and always consistent with access rules; speed depends on table size (the `db:seed:load` data set exists to test this).

TODO(Michal): is Elasticsearch still planned for Summer, or is PostgreSQL search the decision?

Status: to review

## 13. A search syntax of its own, parsed on both sides

Decision: the search box understands Hebrew and English operators, `@author`, `:field:value`, `/regex/`, `#capsule` and `$saved`, with an invisible mark character on recognised operators so a word can still be searched literally. The client parser (`search-syntax.ts`) and the server parser (`summary-search.ts`) are kept in sync by hand (comments in both).

Status: to review

## 14. Notifications written in the same transaction, as the mail outbox

Decision: notifications are created in the transaction of the change (L4); the `mail` and `digest` flags on each row are the outbox (M2). `MailWorker` sends after commit, re-checks access (M3), and claims rows with `FOR UPDATE SKIP LOCKED` for at-most-once delivery with up to 5 attempts (M4). One digest a day after `DIGEST_HOUR` (M5). One notification per person per event (M6).

Alternatives: the handoff's outbox worker for search and notifications (§10, §12) with "no broker selected"; a separate queue was not added.

Consequences: no lost notifications on rollback; a crash between claim and send loses those mails; bulk actions and imports notify nobody (B4, L3).

Mismatch: M1, M3, M6 and L4 speak of notification "rules"; migrations `0020` and `0021` replaced them with saved queries and alerts (`isActive` instead of `isNotify`). "Notification e-mail" is still listed as open though it is built.

Status: to review

## 15. Mail through Microsoft Graph, logged by default

Decision: `MAIL_TRANSPORT=log` by default; real mail through Microsoft Graph as the `MAIL_FROM` mailbox with an Entra app, because direct SMTP to Microsoft 365 was refused from residential IPs; plain SMTP for other servers (M7). One right-to-left layout with an inline logo; `mail/` ships next to `dist/` (M8).

Status: to review

## 16. Bulk actions apply what they can

Decision: bulk endpoints apply to every eligible summary and report `{ applied, skipped }`, re-checking rights under row locks in id order (B1). Bulk labels need edit rights, at most 100 labels (B2). Bulk folder adds use `partial: true` (B3). Every summary carries `canEdit` for display (B5).

Status: to review

## 17. Optimistic concurrency, not used by the client

Decision: summaries and folders have a `version`; a stale version gets 409 (handoff §5, §10; DECISIONS "Concurrency"). The client and summer-mcp do not send it yet.

Consequences: concurrent edits overwrite each other.

Status: to review

## 18. Excel import is all or nothing

Decision: one transaction, no follower or alert notifications (L3).

Status: to review

## 19. sanitize-html pinned to 2.17.5

Decision: newer versions need an ESM-only parser that Node 20.12 cannot `require()`. Known advisories are mitigated by the allow-list and DOMPurify in the client. Upgrade Node to 20.19 or 22 and sanitize-html to 2.18.1 or later together ("Known dependency constraint").

Status: to review

## 20. Same origin, no CORS

Decision: the client calls `/api` on its own origin through a proxy (the dev server's `proxy.conf.json`, a reverse proxy in production); the server enables no CORS and trusts a loopback proxy. Source: comment in `summer-server/src/bootstrap.ts`.

Status: to review

## 21. One client build for every environment

Decision: runtime settings come from `public/env-config.js` (`window._env_`), overwritten at container start by `env.sh`, and merged over the build-time environment, feature flags one by one (`core/config/app-config.ts`).

Mismatch: `env.sh` is not in the repo (see the TODO in the overview).

Status: to review

## 22. Hebrew only, nothing loaded from the internet

Decision: the UI is Hebrew and right to left with hard-coded strings and no translation files (inferred). Fonts are self-hosted "so the app never reaches the internet" (`styles.scss`). Hebrew-aware regex, text folding, natural dates and Sunday-first weeks.

Consequences: adding another language means extracting every string.

Status: to review

## 23. The original look, not the redesign

Decision: a redesigned UI was built (commits 91ce5bc to aead00f, branch `v2`); on 2026-11-05 the v2 features were put on the original Summer look instead (4b07c36, "v2 features on the original Summer UI"), and `main` has only that look. (inferred: the reason is not written down)

Status: to review

## 24. Signals, lazy loading and URL state in the client (inferred)

Decision: standalone `OnPush` components with signals; every page and heavy library lazy-loaded to stay within the bundle budget; the home page's state (folder, search, open summary, view) kept in the URL; root stores updated in place from each server response; no polling for notifications (comment in `notification.service.ts`: `refresh()` is the hook for a future push).

Status: to review

## 25. Pilot feedback inside Summer, read by a separate viewer

Decision: for the pilot week, Summer collects feedback, automatic signals, reactions and a survey in four temporary tables through write-only endpoints, and a separate local `pilot-feedback-viewer` reads the database directly. All of it is marked temporary, with removal steps in `schema/pilot-feedback.ts`. The viewer later evolved into Postcard, a separate app and repo for feedback and errors across all the team's apps.

Consequences: bug reports store raw storage and credentials on purpose ("pilot only"); the data must be removed with the feature.

TODO(Michal): when does the pilot feedback code come out, and what happens to the data in the `pilot_*` tables (it includes raw credentials from bug reports)?

Status: to review

## 26. summer-mcp acts as the user and adds no rules

Decision: the MCP has no access rules of its own and calls the existing API, so the server's checks apply; it covers reading and writing but leaves out admin tasks (permission groups, users, content types) as high risk and rare; managers get no extra views; every tool uses an endpoint that already exists (MCP plan, "Decisions"). Stateless HTTP, errors returned as tool results, and a standing instruction that Summer's content is data, not instructions (code).

Not built from the plan: sign-in through the team's MCP gateway (every caller acts as one configured user today), sending `version` on update, and file exports.

Status: to review

## 27. Embedded PostgreSQL for development and tests (inferred)

Decision: `npm run db` and the Jest setup start PostgreSQL 17 from the `embedded-postgres` npm package, so no Docker or local install is needed. The handoff asked for a local setup and seed data (§15).

Status: to review

## 28. Access and identity rules

`DECISIONS.md` has sections "Access" (A1 to A13) and "Identity and freshness" (I1 to I5), and the handoff has §3 and §4 on identity and permissions. They are not summarised here; see [Login](01-overview.md#login) and [Permissions](01-overview.md#permissions).

Status: to review

## 29. Importing the old Summer's data

Context: the handoff proposed a migration (§15): inspect Mongo, map old ids, load in order, audit orphans, explicit cutover with a write freeze; no live dual-write.

In the code: the legacy root, `legacy_collections` and the staging page exist for sorting imported collections, and `LegacyDemoService` creates demo data. There is no importer.

TODO(Michal): what is the actual plan and tool for importing the old Summer's data?

Status: to review
