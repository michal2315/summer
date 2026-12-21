# Staging (old Summer collections)

## What it does

The old Summer organised summaries in "collections" ("לקטים"). The new Summer uses folders instead. Imported collections sit as flat folders inside one special folder, the legacy root, and the staging page is where people sort them into the new folders. Sorting is shared: what one manager moves is moved for everyone. The code marks the page as temporary.

## How the user reaches it

`/staging`, from the side-nav link "N לקטים מ-Summer הישן למיון" (N collections from the old Summer to sort). The link only shows while the user manages old collections. The tour has a step for it.

## Client side

- `features/staging/staging-page/staging-page.component.ts` (about 650 lines). Sections: the user's own old summaries in no collection, the collections they manage, and their own summaries inside collections other people manage. Actions: move picked summaries to a folder, release a summary (take it out without placing it), keep a collection as it is (it becomes a top-level folder), move a whole collection in as a subfolder, undo (8 seconds). Warnings appear when a move would hide something from people. Search uses the home page's search box. When everything is sorted, the page congratulates the user and offers to delete empty collections.
- `staging-tree`: the target folder tree; only folders the user manages accept items.
- `sun-progress`: progress drawn as a summer day from sunrise to night.
- Service: `shared/services/legacy.service.ts`.

## Server side

`src/folders/legacy.controller.ts`, `legacy.service.ts`, `legacy.repository.ts`, `legacy-demo.service.ts`. Tables `legacy_collections`, `legacy_releases`; the legacy root is the folder with `is_legacy_root` (migration `0023`).

| Method and path | What it does |
| --- | --- |
| `GET /api/legacy` | Overview: root id, collections, unfiled, authored, progress, and `demo` |
| `POST /api/legacy/search` | Which items in each collection match a search (capped at 5000) |
| `GET /api/legacy/:id/items` | Items waiting in a collection |
| `POST /api/legacy/:id/items/move` | Move into a managed folder outside the legacy root |
| `POST /api/legacy/:id/items/release` | Take out without placing |
| `POST /api/legacy/:id/items/restore` | Undo a release or move |
| `POST /api/legacy/:id/restore` | Put a moved collection back |
| `POST /api/legacy/demo-reset` | Development only: reset the demo collections |

Nothing can be added to the legacy root; things only leave it.

## Demo mode

In development `GET /api/legacy` returns `demo: true`, and the page shows a button that resets every demo collection "as at sunrise" (`LegacyDemoService`). Production answers 403.

TODO(Michal): how do the real old-Summer collections get into the legacy root? There is no importer in the server, only the demo data.

## Login

To be filled in by Michal.

## Permissions

To be filled in by Michal.

## Main files

- `summer-client/src/app/features/staging/*`, `summer-client/src/app/shared/services/legacy.service.ts`
- `summer-server/src/folders/legacy.*.ts`, `legacy-demo.service.ts`
