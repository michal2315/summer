# Server architecture

`summer-server` is a NestJS 11 app on Express, with PostgreSQL 17 through Drizzle ORM. It is a modular monolith: one module per feature, each with a controller, a service that holds the rules and a repository that holds the SQL.

![Server modules](diagrams/server-modules.png)

## Startup

- `src/main.ts` loads `.env` with `dotenv`, creates the app with buffered logs, calls `configureApp` and listens on `PORT` (8080). It logs `Summer API listening on http://localhost:<port>/api`.
- `src/bootstrap.ts` (`configureApp`, shared with the e2e harness):
  - global prefix `api`;
  - `x-powered-by` off and `trust proxy` set to loopback;
  - no CORS (the client is same-origin through a proxy);
  - JSON and urlencoded bodies up to 2 MB, except `/api/pouch-formats`, which takes 25 MB because Pouch documents carry inline images;
  - no static file serving: the client is served separately.
- `src/app.module.ts` imports, in order: `ConfigModule`, `DatabaseModule`, `AuthModule`, `CapsulesModule`, `PermissionsModule`, `UsersModule`, `ContentTypesModule`, `LabelsModule`, `SummariesModule`, `MilestonesModule`, `CommentsModule`, `FoldersModule`, `NotificationsModule`, `QueriesModule`, `PouchModule`, `UserGroupsModule`, `WhatsNewModule` and `PilotFeedbackModule` (marked "temporary: pilot week only"). It registers `HealthController` and the global `AllExceptionsFilter`.
- `ConfigModule` exposes the validated config as the `APP_CONFIG` token (`src/config/app-config.ts`). There is no `@nestjs/config`.

## Request handling conventions

- Every body and query is typed `unknown` in the controller and parsed with a zod schema through `parse(schema, value)` (`src/common/validation.ts`). There are no DTO classes or class-validator. A failure is a 400 `{ message: 'Validation failed', issues: [...] }`.
- Route ids go through `IdPipe`: anything that is not a UUID is a 404.
- A missing or hidden record is a 404; a visible record the caller may not change is a 403.
- POST answers 201 unless the handler says `@HttpCode(200)`.
- Response shapes are interfaces in `src/common/api-types.ts`. They keep the field names of the old MongoDB-based Summer (`_id`, `creationDate`, `user`) so the client contract did not change. See [API contract](05-api-contract.md).
- Bulk endpoints apply to every eligible id and answer `{ applied, skipped: [{ id, reason }] }`.
- Rich text arrives as Quill HTML and is cleaned with an allow-list (`src/common/html.ts`, `sanitizeQuill`).
- Route order matters in a few controllers. Literal routes are declared before parameter routes, and `SumaroonsController` is registered before `SummariesController` so that `GET /summary/:id/sumaroons` is not caught by `GET /summary/:id/:isMine`.

## Errors

`AllExceptionsFilter` (`src/common/all-exceptions.filter.ts`):

- `HttpException`: its status and body.
- PostgreSQL errors (unwrapped from Drizzle): unique violation and serialization failures become 409, foreign key, check, not-null and bad-input errors become 400. The answer is a generic "Request conflicts with stored data"; the code and constraint are logged as a warning.
- Anything else: 500 "Internal server error", with the stack in the log. SQL and stacks never reach the client.

## Logging

Nest's built-in `Logger` in its default text format. There is no JSON logging and no request logging. Contexts in use include `Bootstrap`, `HTTP`, `DatabaseService`, `FilesService`, `MailWorker`, `Mail` and `TrashPurger`. The CLI scripts write to the console with prefixes such as `[migrate]` and `[seed]`.

## Transactions

`DatabaseService` (`src/database/database.service.ts`) keeps the active transaction in `AsyncLocalStorage`. Its `db` getter returns the current transaction or the pool, `transaction()` joins an outer transaction when there is one, and `afterCommit()` runs side effects (such as deleting replaced files) only after a commit. Services can call several repositories and the work stays atomic. Edits lock the summary row with `FOR UPDATE` and re-check rights inside the transaction.

## Modules and endpoints

All paths are under `/api`. Response type names are from `src/common/api-types.ts`.

### Health

| Method and path | What it does |
| --- | --- |
| `GET /health` | Database ping. `{ status: 'ok', db: 'up' }` or 503 `degraded` |

### Summaries (`src/summaries`)

The largest module. See [Summaries](features/summaries.md), [Running summaries](features/running-summaries.md) and [Exports and imports](features/exports.md).

| Method and path | What it does |
| --- | --- |
| `GET /summary/user/:userId?<search>` | The list and search endpoint: a page of summaries plus counts per bucket (published, drafts, tagged, favourites) |
| `GET /summary/count?<search>` | Live count for advanced search |
| `GET /summary/access-stats?<search>` | How many results the caller sees, how many match but are hidden from them |
| `GET /summary/:id/:isMine` | One summary; records "seen". `isMine` is a leftover segment and is ignored |
| `POST /summary` | Create. Multipart: field `summary` holds the JSON payload, `files` the attachments |
| `PUT /summary` | Update. Multipart, payload includes `id`; `files` lists existing names to keep |
| `DELETE /summary` | Move to the trash. Body `{ id }` |
| `GET /summary/trash`, `GET /summary/trash/:id` | The caller's trash (last 30 days), one item read-only |
| `PUT /summary/restore` | Restore from the trash |
| `PUT /summary/color` | Card colour |
| `PUT /summary/to-draft` | Back to draft |
| `PUT /summary/updateTimelineTitle` | Title used on timelines |
| `POST /summary/bulk/labels`, `/bulk/color`, `/bulk/to-draft`, `/bulk/delete` | Bulk actions |
| `GET /summary/download?summaryId=&fileName=` | Download an attachment |
| `POST /summary/download/template` | Empty Excel template |
| `POST /summary/download/excel` | Excel export |
| `POST /summary/download/word` | Word table export |
| `POST /summary/export/data` | Summaries as JSON for a Pouch export (at most 500) |
| `POST /summary/upload/excel` | Excel import (multipart) |
| `GET /summary/:id/sumaroons?text=&order=` | Sumaroons of a running summary |
| `POST /summary/:id/sumaroons` | Add a sumaroon |
| `PUT /summary/:id/sumaroons/:sumaroonId` | Edit a sumaroon |
| `DELETE /summary/:id/sumaroons/:sumaroonId` | Delete a sumaroon |
| `GET /field/summaries?fieldId=&value=` | Summaries with this custom field value (duplicate warning) |
| `GET /notifications/feed?queryId=&kinds=&unread=&offset=` | The notifications page feed, 20 per page (lives here because it needs `SummariesService`) |

### Comments (`src/comments`)

| Method and path | What it does |
| --- | --- |
| `PUT /comment` | Add a comment with mentions; notifies the author and those mentioned |
| `DELETE /comment/:id` | Delete your own comment |

### Folders and staging (`src/folders`)

See [Folders](features/folders.md) and [Staging](features/staging.md).

| Method and path | What it does |
| --- | --- |
| `GET /folder` | Every visible folder, flat, with counts |
| `POST /folder/create` | New folder |
| `POST /folder/edit/:id` | Rename, change managers and access |
| `POST /folder/:id/move` | Move a folder and its subtree |
| `DELETE /folder/:id` | Delete a folder and its subfolders; summaries stay |
| `GET /folder/:id/items` | Summaries in a folder |
| `POST /folder/:id/items` | Add summaries (`partial: true` for bulk mode) |
| `POST /folder/:id/items/remove` | Take summaries out |
| `GET /legacy` | Staging overview |
| `POST /legacy/search` | Which items in each old collection match a search |
| `GET /legacy/:id/items` | Items waiting in an old collection |
| `POST /legacy/:id/items/move`, `/items/release`, `/items/restore` | Move into a folder, take out, undo |
| `POST /legacy/:id/restore` | Put a moved collection back |
| `POST /legacy/demo-reset` | Development only: reset the demo collections (403 in production) |

### Queries: saved searches and alerts (`src/queries`)

See [Saved searches and alerts](features/saved-searches-and-alerts.md).

| Method and path | What it does |
| --- | --- |
| `GET /queries` | Own queries plus shared ones the caller has an alert on |
| `GET /queries/shared?q=&offset=` | Others' shared queries, 30 per page |
| `GET /queries/:id` | One query |
| `POST /queries` | Create |
| `POST /queries/:id/copy` | Private copy |
| `PUT /queries/:id` | Update (owner) |
| `DELETE /queries/:id` | Delete (owner) |
| `PUT /queries/:id/alert`, `DELETE /queries/:id/alert` | Set or remove the caller's alert |

### Notifications (`src/notifications`)

See [Notifications](features/notifications.md) and [Mail and background jobs](06-mail-and-background-jobs.md).

| Method and path | What it does |
| --- | --- |
| `GET /notifications` | The bell's list |
| `PUT /notifications/viewed/:id`, `PUT /notifications/all-viewed` | Mark viewed |
| `GET /notifications/preferences`, `PUT /notifications/preferences` | E-mail switches |

### Users (`src/users`)

See [Profile, people and preferences](features/profile.md).

| Method and path | What it does |
| --- | --- |
| `GET /user` | The caller, with pins, favourites, follows and preferences |
| `GET /user/ids?_ids=`, `/user/query/:prefix`, `/user/name/:text`, `/user/:username` | User lookups |
| `PUT /user/preferences` | Preferences |
| `POST /user/pinned-label`, `/pinned-permission`, `/pinned-user`, `/favorite-label` | Toggle pins and favourites |
| `POST /user/favorite-permission` | Does nothing; kept for the client |
| `PUT /user/favorite`, `POST /user/favorite/bulk` | Favourite summaries |
| `GET /user/templates`, `POST /user/templates`, `DELETE /user/templates/:id` | Personal form templates (at most 30) |
| `PUT /user/add-follow/:userId`, `DELETE /user/remove-follow/:userId` | Follow and unfollow |

### User groups (`src/user-groups`)

| Method and path | What it does |
| --- | --- |
| `GET /user-groups`, `GET /user-groups/shared?q=&offset=` | Own and shared groups |
| `POST /user-groups`, `POST /user-groups/:id/copy`, `PUT /user-groups/:id`, `DELETE /user-groups/:id` | Manage |

### Pouch formats (`src/pouch`)

See [Exports and imports](features/exports.md).

| Method and path | What it does |
| --- | --- |
| `GET /pouch-formats`, `GET /pouch-formats/shared?q=&offset=`, `GET /pouch-formats/:id` | Read formats |
| `POST /pouch-formats`, `POST /pouch-formats/:id/copy`, `PUT /pouch-formats/:id`, `DELETE /pouch-formats/:id` | Manage |
| `POST /pouch-formats/docx` | Render a filled document to Word |

### Catalog and lookups

| Method and path | Module | What it does |
| --- | --- | --- |
| `GET /content-type` | `content-types` | Content types and their fields |
| `GET /field` | `content-types` | Custom field definitions |
| `GET /labels?text=&skip=` | `labels` | Label autocomplete, 20 per page |
| `GET /capsules?q=&limit=&ids=&names=` | `capsules` | Capsule autocomplete or lookup (60 s cache, mock provider) |
| `GET /milestones/:userId` | `milestones` | Milestone ids an author earned |
| `GET /whats-new`, `POST /whats-new/acknowledge` | `whats-new` | Release notes seen or not |
| `GET /permissions`, `GET /permissions/user`, `GET /permissions/permitted`, `PUT /permissions`, `DELETE /permissions/:id` | `permissions` | See [Permissions](01-overview.md#permissions) |
| `GET /auth/dev-token`, `GET /auth/dev-sso` | `auth` | See [Login](01-overview.md#login) |

### Pilot feedback (`src/pilot-feedback`, temporary)

`POST /feedback`, `/feedback/signals`, `/feedback/reactions`, `/feedback/survey`. Write-only. See [Pilot feedback](features/pilot-feedback.md).

## Stand-ins and placeholders

- Capsules: `MockCapsuleProvider` (`src/capsules/mock-capsule.provider.ts`) serves fixed demo capsules with a short fake delay. It is meant to be replaced by the external capsules service behind the `CapsuleProvider` adapter (`src/capsules/capsule.ts`), wired in `capsules.module.ts`.
- Mail: the default transport only logs (`MAIL_TRANSPORT=log`).
- Staging demo: `LegacyDemoService` (`src/folders/legacy-demo.service.ts`) creates and resets demo "old Summer" collections in development.
- Seed data: `src/database/seed/seed.ts` (a port of the client's former mock database) and `load.ts` (random bulk data).

TODO(Michal): what is the real capsules service (address, API), and how will old-Summer collections be imported into the legacy root in production? No importer exists in the server.

## Main files

- `summer-server/src/main.ts`, `src/bootstrap.ts`, `src/app.module.ts`, `src/config/app-config.ts`
- `src/common/validation.ts`, `src/common/api-types.ts`, `src/common/all-exceptions.filter.ts`, `src/common/html.ts`
- `src/database/database.service.ts`
- One folder per module under `src/`
