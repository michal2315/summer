# Saved searches and alerts

## What it does

Any search can be saved as a query with a name. A query can be a favourite, can be shared so others can find, run, copy or follow it, and can have an alert. An alert notifies the user in the app when a new or edited summary matches, and optionally by e-mail at once or in a daily digest. Following someone else's shared query means setting an alert on it.

## How the user reaches it

- From the search box: save (Alt+S), alert (Alt+A), or run a saved query with `$name`.
- `/notifications`: the side panel has tabs for alerts, my searches and shared searches.
- `/notifications/create` and `/notifications/:id/edit`: the alert editor (name, simple or advanced search, filter chips, how to be told). Switching from advanced to simple drops the conditions.
- The own-profile shelf has a saved searches tab with an editor dialog.

## Client side

- `features/notifications/create-notification`, `my-queries`, `shared-queries`; `features/profile/saved-searches`, `saved-search-editor`.
- `shared/services/query.service.ts` (`QueryService`): one cached list for the whole app, with `queries`, `alerting` and `matching(search)`.
- The feed explains why an alert fired (`query.why`, the search in words).

## Server side

`src/queries` (`QueriesController`, `QueriesService`, `QueriesRepository`, `query-search.ts`). Endpoints: see [Server architecture](../02-server-architecture.md#queries-saved-searches-and-alerts-srcqueries).

- At most 100 queries per user. Two queries of one user that select the same summaries are refused with 409 (`searchKey` in `query-search.ts`).
- Unsharing a query removes other people's alerts on it.
- Alerts are checked when a summary is published or edited, inside the same transaction; `query_alert_hits` makes sure each summary is reported once per alert. See [Notifications](notifications.md).
- `src/notifications/alert-explain.ts` turns a search into Hebrew words for the feed and the e-mails.

## Data shapes

`IQuery`, `IQueryAlert` (client models); tables `queries`, `query_alerts`, `query_alert_hits`.

## Edge cases and gotchas

- `DECISIONS.md` still talks about notification "rules"; they were replaced by queries and alerts in migrations `0020` and `0021`. The flag that was `isNotify` is now `isActive`.

## Main files

- `summer-client/src/app/features/notifications/*`, `summer-client/src/app/shared/services/query.service.ts`
- `summer-server/src/queries/*`, `summer-server/src/notifications/alert-explain.ts`
