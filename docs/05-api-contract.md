# API contract

The client and the server do not share code. Each side has its own copy of the API types:

- Client: `summer-client/src/app/shared/models/index.ts` (about 615 lines). Its header says "Data contract, spec §8 / §12. Field names match the existing backend." It holds `ISummary`, `ISumaroon`, `IFolder`, `IQuery`, `IQueryAlert`, `IPouchFormat`, `IUserGroup`, `ISummarySearch`, `IQueryGroup`, the staging types and more.
- Server: `summer-server/src/common/api-types.ts`, which says the types mirror the client's and keep the old Mongo-era names (`_id`, `creationDate`, `user`) although the database underneath does not use them.

When you change an endpoint's shape, change both files.

TODO(Michal): comments refer to a "spec" by section (§8, §9.2, §10.12, §11.1, §12, §15). Where is that spec?

## Other things kept in sync by hand

| Client | Server | What |
| --- | --- | --- |
| `shared/utils/search-syntax.ts` | `src/summaries/summary-search.ts` (`parseQuery`, `FIELD_NAMES`, `COLOR_NAMES`) | Search box syntax |
| `features/summaries/advanced-search/query-tree.ts` | `src/summaries/summary-search.ts` | Advanced search fields and operators |
| `shared/utils/search-regex.ts` | `src/common/sql.ts` (`pgRegex`) | Which regular expressions are allowed |
| `shared/easter-eggs/milestones` | `src/milestones/milestones.repository.ts` | Milestone ids |
| `shared/models/colors.ts` | milestones SQL | Summary colour palette |
| `public/whats-new/<version>.html` | `RELEASES` in `src/whats-new/whats-new.module.ts` | Release notes versions |

## Shapes worth knowing

- Summary create and update are multipart: field `summary` holds the JSON payload (`payloadSchema` in `summaries.service.ts`), `files` holds the attachments.
- `GET /summary/user/:userId` returns `{ summaries, lengths: { summary, draft, tagged, favorite } }`. The client also copes with `lengths` as a bare number, which a comment says has been seen.
- Bulk results: `{ applied: string[], skipped: { id, reason }[] }`, with reasons `not-found`, `not-editor`, `too-many-labels` or `draft`.
- Every summary in a response carries `canEdit`, used only for display.
- Summaries carry an optional `version`. The server returns 409 when a stale version is sent, but the client does not send it yet.
