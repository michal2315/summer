# Pilot feedback (temporary)

## What it does

During the Summer v2 pilot, users can send feedback from inside the app, and the app records problems on its own. The code says the whole feature goes after the pilot. The data is read with [pilot-feedback-viewer](../pilot-feedback-viewer.md), which later grew into Postcard.

It collects four things:

| What | How | Endpoint |
| --- | --- | --- |
| Feedback | A round button in the corner (Alt+K): kind (bug, confusing, idea, other), message, a screenshot taken when the form opens, an optional "point at it" element, and recorded context | `POST /api/feedback` |
| Signals | Automatic: JS errors, failed requests (no response, 400, 413, 5xx), rage clicks, dead clicks | `POST /api/feedback/signals` |
| Reactions | A thumbs up or down card after key actions (create, edit, search, export, organise, bulk, running, alert, comment), rate-limited | `POST /api/feedback/reactions` |
| Survey | A survey (`pilot-v1`); its button is hidden | `POST /api/feedback/survey` |

## How the user reaches it

The widgets show when `features.feedback` is on. It is on by default in every build and can be switched off at runtime through `env-config.js`.

## Client side

`features/pilot-feedback`:

- `provide-feedback.ts`: starts the recorder and signals at app start.
- `feedback.interceptor.ts`: sees every API call, reports serious failures as signals and offers reactions after successful key actions. It skips `api/feedback` calls.
- `feedback-recorder.service.ts`: rolling logs of console, network (failed requests with their bodies, truncated), freezes, navigation and clicks. `click-signals.ts`: rage and dead clicks.
- `feedback-button`, `screenshot.ts` (html2canvas-pro, loaded on demand), `element-picker.ts`, `reactions`, `survey`, `pilot-widgets`.
- `feedback-context.ts`: what each kind sends. A bug sends the most. 

Gotcha: a bug report includes local and session storage and the user's credentials, raw and decoded; the comment says "Raw on purpose (pilot only)". This data sits in the `pilot_feedback` table.

## Server side

`src/pilot-feedback/pilot-feedback.module.ts` (controller, repository and module in one file). Write-only; there are no read endpoints. The server adds `context.server` (username, full name, department, time received) so a report keeps its sender if the user is deleted. Size caps keep context and screenshot under the 2 MB body limit (context up to 400,000 characters for feedback; screenshot data URL up to 1.4 million characters).

Tables: `pilot_feedback`, `pilot_signals`, `pilot_reactions`, `pilot_survey_responses` (`src/database/schema/pilot-feedback.ts`, migrations `0028` and `0029`). The schema file's header says how to remove them: drop the file, its export in `index.ts` and `src/pilot-feedback`, and add a migration that drops the tables.

`npm run feedback:export [-- <dir>]` writes every `pilot_feedback` row as JSON, its screenshot and an `index.csv` (with a byte-order mark so Excel reads Hebrew), by default into `./feedback-export`, which is git-ignored.

## Main files

- `summer-client/src/app/features/pilot-feedback/*`
- `summer-server/src/pilot-feedback/*`, `summer-server/src/database/schema/pilot-feedback.ts`
- `pilot-feedback-viewer/`
