# Summaries

## What it does

A summary is the main record in Summer: a title, rich-text content and notes, a content type with its custom fields, labels, an event date (with or without a time), a department, tagged people and groups, folders, attachments and a card colour. People write, edit, comment on, favourite, colour, bulk-edit and delete summaries. Deleted summaries stay in a trash for 30 days.

A summary is either a regular summary or a running summary (see [Running summaries](running-summaries.md)). The kind is fixed when it is created. A summary is a draft until it is published; a draft only needs a title.

## How the user reaches it

- The home page `/summaries` lists summaries for the folder picked in the side nav; a click opens one in the side panel (`?summaryId=`).
- `/summaries/:id` is a summary's own full page; "open in a new tab" goes there.
- "תמצית חדשה" (new summary, Alt+N) on the home page and on one's own profile opens `/summaries/new`; edit opens `/summaries/:id/edit`.
- Profiles list a person's summaries, and one's own profile has tabs for summaries, drafts, tagged and favourites.

## Client side

- List: `features/summaries/summary-browser` (list, search and detail panel, shared by the home page and the profile), `summary-list`, `summary-card`, `summaries-table` (table view, columns from `config.summariesTableFields`), `sort-row`, `access-count` ("showing X of Y"), `match-snippets` and `match-nav` (where the search matched, and ↑/↓ between hits). Infinite scroll in card view; pages in table view. State: `summary-list.store.ts` (`SummaryListStore`, one per page).
- Detail: `summary-detail` (side panel or full page) with `comments` (mentions of people and groups) and, for running summaries, a read-only sumaroon list. It shows the last opened copy from sessionStorage at once, then reloads, which also records that the user has seen it.
- Form: `create-summary/create-summary.component.ts` (about 1050 lines). Content type and its fields, Quill content and notes, labels (type `#` before a word), one tag field for people, groups and user groups, a folder tree picker, attachments, extra fields, and templates for the sharing section (`/api/user/templates`). A soft warning appears when a custom field value is already used by another summary (`GET /api/field/summaries`). Unsaved form state is kept in localStorage `summaryFormDraft` and offered back on return; leaving asks for confirmation.
- Actions: `summary-actions.service.ts` (favourite, timeline, delete), `summary-actions-bar` (select mode, Alt+M, with bulk folder, labels, colour, timeline, export, favourite, to draft, delete). `bulk-scope.ts` picks which selected rows an action can apply to.
- Delete goes through `shared/services/delete-confirm.service.ts`, with a "delete and don't ask again" option for the session.
- Services: `shared/services/summary.service.ts`, `comment.service.ts`, `label.service.ts`, `content-type.service.ts`, `summary-template.service.ts`.

## Server side

`src/summaries` (`SummariesController`, `SummariesService`, `SummariesRepository`, `summary.mapper.ts`, `files.service.ts`) and `src/comments`. Endpoints: see [Server architecture](../02-server-architecture.md#summaries-srcsummaries).

- Create and update are multipart (`summary` JSON field plus `files`). The payload schema is `payloadSchema` in `summaries.service.ts`.
- An edit locks the row with `FOR UPDATE`, re-checks rights, and increments `version`.
- Content and notes are cleaned with the Quill allow-list (`src/common/html.ts`) and also stored as plain text for search.
- Attachments are stored on disk at `UPLOAD_DIR/<summaryId>/f_<name>`, written inside the transaction and removed if it rolls back. Hebrew file names are fixed up from latin1. Limits: `MAX_FILE_MB` per file, `MAX_FILES_PER_SUMMARY` per request.
- Delete sets `deleted_at` (trash). `GET /summary/trash` lists what the caller wrote or could edit; `PUT /summary/restore` puts it back as it was (folders, sumaroons, files). `TrashPurger` deletes for good after 30 days.
- Saving a summary creates tag, follow and alert notifications in the same transaction. See [Notifications](notifications.md).
- `GET /summary/access-stats` tells the home page how many matching summaries exist that the user cannot see, without saying which.

## Data shapes

`ISummary`, `ISummarySearch` and related types in `summer-client/src/app/shared/models/index.ts`; `ApiSummary` in `summer-server/src/common/api-types.ts`. See [API contract](../05-api-contract.md).

## Edge cases and gotchas

- `GET /summary/:id/:isMine`: the second segment is a leftover and is ignored.
- Labels exist only through summaries: saving a summary with a new label creates it.
- Drafts cannot be placed in folders and are visible only to their writer.
- The client does not send `version`, so two people editing the same summary at once overwrite each other (last save wins).
- `DECISIONS.md` L1 says deletion is permanent; the code has had a trash since migration `0030`.

## Login

To be filled in by Michal.

## Permissions

To be filled in by Michal.

## Main files

- `summer-client/src/app/features/summaries/*`
- `summer-server/src/summaries/summaries.controller.ts`, `summaries.service.ts`, `summaries.repository.ts`, `files.service.ts`, `trash-purger.ts`
- `summer-server/src/comments/*`
