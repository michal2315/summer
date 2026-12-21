# Folders (the home page)

## What it does

Folders are a tree for organising summaries. They are only for navigation: being in a folder does not change who can see a summary. A summary can be in any number of folders; it is the same summary in each, not a copy. The home page shows the summaries of the folder picked in the side-nav tree, including its subfolders, or all summaries, or the summaries in no folder.

## How the user reaches it

- `/summaries` is the home page (the logo, Alt+1, and `/` all lead there).
- The folder tree is in the side nav on every page.
- Query parameters: `folderId` (`none` for summaries in no folder), `summaryId`, `runningId`.

## Client side

- `features/hierarchy/hierarchy-page`: hosts the summary browser, or an embedded running summary, with breadcrumbs and subfolder cards (`folder-cards`) above the list.
- `folder-tree/folder-tree.component.ts` (about 600 lines): expand and collapse, folder contents loaded on first expand and shown 50 at a time, search over folder names only, a right-click menu, "pick up and click to move" for folders and summaries with a 6-second undo, and drag a summary card onto a folder to add it (hovering a closed folder for 700 ms opens it). Clicking a summary in the tree opens its full page.
- `folder-editor-modal` (name, managers, access) and `add-to-folder-modal` (search summaries by title and add them), both loaded on demand.
- State: `folder-tree.store.ts` (`FolderTreeStore`): folders, items per folder, the unfiled count, children and totals. It reloads when folders or summaries change. The constant `NO_FOLDER = 'none'`.
- Whether the search is kept or cleared when moving between folders follows the `folderSearch` preference (default: clear).
- Service: `shared/services/folder.service.ts`.

## Server side

`src/folders/folders.controller.ts`, `folders.service.ts`, `folders.repository.ts`, `folder.access.ts`.

| Method and path | What it does |
| --- | --- |
| `GET /api/folder` | Every visible folder as a flat list with `parentId`, `itemCount`, `subtreeCount`, `hiddenCount`, managers |
| `POST /api/folder/create` | New folder |
| `POST /api/folder/edit/:id` | Rename, managers, access (never moves) |
| `POST /api/folder/:id/move` | Move with its subtree; checks for cycles |
| `DELETE /api/folder/:id` | Delete with its subfolders; the summaries only leave the tree |
| `GET /api/folder/:id/items` | Summaries in the folder |
| `POST /api/folder/:id/items` | Add (keeps other placements). All or nothing, or `partial: true` for bulk |
| `POST /api/folder/:id/items/remove` | Take out |

The client builds the tree from the flat list. The unfiled count comes from `GET /api/summary/user/:id?noFolder=true&limit=1`.

## Edge cases and gotchas

- Drafts and sumaroons cannot be placed in folders.
- Nothing can be added to the legacy root or the old collections inside it; see [Staging](staging.md). The legacy root only shows while it holds collections the user can see.
- Saving a summary never removes it from a folder the editor cannot see.
- `docs/hierarchy-api.md` (an earlier note) and `DECISIONS.md` F3 and F5 say a summary is in at most one folder and folders cannot move. Both changed (migrations `0016` and `0014`). `hierarchy-api.md` also describes the old client mock's access rules, not the server's.

## Login

To be filled in by Michal.

## Permissions

To be filled in by Michal.

## Main files

- `summer-client/src/app/features/hierarchy/*`, `summer-client/src/app/shared/services/folder.service.ts`
- `summer-server/src/folders/folders.*.ts`, `folder.access.ts`
