# Running summaries and sumaroons

## What it does

A running summary ("תמצית רצף") follows a subject over a date range. Its content is a timeline of dated entries called sumaroons ("תמציתוניות"). A sumaroon has only a date inside the range, an optional link and rich-text content. Everything else (title, content type, folders, editors) comes from the running summary.

![Adding a sumaroon](../diagrams/sumaroon-sequence.png)

## How the user reaches it

- In the summary form, choose the running kind and a date range. A new running summary is saved together with its first sumaroons, which are created right after it, in order.
- A running summary's card or tree row opens `/running/:id`. On the home page it can show in place of the list (`?runningId=`).
- `/running/:id?add=1` opens the new-sumaroon form.

## Client side

- `features/running/running-page/running-page.component.ts`: details in a side column and the timeline beside it. Has an `embedded` input for the home page. A non-running id redirects to the regular page.
- `sumaroon-timeline`: a vertical timeline grouped by month; editors add, edit and delete here.
- `sumaroon-editor`: the date must be within the range; the link must be http or https.
- `features/summaries/running/sumaroon-list`: the read-only list inside the summary detail.
- Service: `shared/services/sumaroon.service.ts`; `changed$` emits the running summary's id after any change.

## Server side

`src/summaries/sumaroons.controller.ts`, `sumaroons.service.ts`, `sumaroons.repository.ts`:

| Method and path | What it does |
| --- | --- |
| `GET /api/summary/:id/sumaroons?text=&order=asc|desc` | List, with optional text filter |
| `POST /api/summary/:id/sumaroons` | Add (`date`, `link`, `content`) |
| `PUT /api/summary/:id/sumaroons/:sumaroonId` | Edit |
| `DELETE /api/summary/:id/sumaroons/:sumaroonId` | Delete |

Adding a sumaroon to a published running summary notifies followers and matching alerts. Triggers in migration `0027` make sure every sumaroon fits its running summary's range, including when the range changes.

## Data shapes

`ISumaroon` (client models), `ApiSumaroon` (server). Summary cards carry `sumaroonPreview` (the first few); exports get all `sumaroons`.

## Edge cases and gotchas

- Sumaroons used to be rows in `summaries`; migration `0027` moved them to their own table. The design handoff proposed the single-table design, so that document is out of date here.
- Sumaroons are always shown in date order.
- A sumaroon no longer has its own page; old `/running/:id/s/:sumaroonId` links redirect.
- Sumaroons cannot be placed in folders.
- Deleting a running summary sends it and its sumaroons to the trash together.

## Main files

- `summer-client/src/app/features/running/*`, `summer-client/src/app/features/summaries/running/*`
- `summer-server/src/summaries/sumaroons.*.ts`
