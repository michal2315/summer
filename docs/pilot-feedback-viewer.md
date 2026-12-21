# pilot-feedback-viewer

`pilot-feedback-viewer/` is a small, local, read-only web app for reading the feedback collected during the Summer v2 pilot. Its `package.json` calls it temporary, and `server.mjs` says to delete the folder after the pilot. It was added in one commit (575da33, 2026-12-14).

It evolved into Postcard, a separate app and repo for monitoring feedback and errors across all of the team's apps.

## How it works

The pilot data comes from Summer itself. When the client's `features.feedback` flag is on, Summer shows a feedback button and records context in the background. The client posts to four write-only endpoints in summer-server's `PilotFeedbackModule` (`summer-server/src/pilot-feedback`): `POST /api/feedback`, `/api/feedback/signals`, `/api/feedback/reactions` and `/api/feedback/survey`. These fill four tables: `pilot_feedback`, `pilot_signals`, `pilot_reactions` and `pilot_survey_responses`. See [Pilot feedback](features/pilot-feedback.md).

summer-server has no endpoint to read them back. The viewer reads the tables straight from Summer's PostgreSQL database:

- `server.mjs` is a plain Node HTTP server with one dependency, `pg`.
- The database connection is read-only (`default_transaction_read_only=on`, pool of 3).
- The server binds to `127.0.0.1` only and refuses every method except GET.
- It serves its own JSON endpoints (`/api/feedback`, `/api/feedback/:id`, `/api/feedback/:id/screenshot`, `/api/signals`, `/api/signals/occurrences`, `/api/reactions`, `/api/survey`) and the static UI in `public/`.

The UI is vanilla JavaScript with four pages:

- Feedback: a list and a detail view with the screenshot, page facts and tabs for console, network, files, freezes, activity, storage and raw JSON.
- Errors and frustration: automatic signals (JS errors, failed requests, rage clicks, dead clicks) grouped by fingerprint.
- Reactions: thumbs up and down after key actions.
- Survey: hidden.

"Handled" marks and private notes are kept in the browser's localStorage. The viewer never writes to the database.

## How to run it

```
cd pilot-feedback-viewer
npm install
npm start          # http://localhost:4321
```

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `4321` | Port to listen on |
| `DATABASE_URL` | the `DATABASE_URL` line in `../summer-server/.env`, otherwise the local dev database on port 5433 | Summer's PostgreSQL database |

It needs Node 20.12 or newer and a Summer database that has run the pilot feedback migrations.

summer-server also has `npm run feedback:export [-- <dir>]`, which writes every `pilot_feedback` row as JSON, its screenshot and an `index.csv`, without the viewer.
