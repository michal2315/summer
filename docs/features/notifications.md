# Notifications

## What it does

Users are told when they are tagged, when someone comments on their summary or mentions them, when someone they follow publishes, and when an alert matches. They see this in a bell and on a notifications page, and by e-mail if they want.

## How the user reaches it

- The bell (Alt+B) in the top bar of summary lists shows recent notifications with an unread badge. Clicking one marks it viewed and opens `/notifications?summaryId=...&alertQuery=...`.
- `/notifications` shows a feed of every notification with its summary's card, filter chips by kind (alert, tag, comment, mention, follow), an unread-only switch, and a collapsible side panel with saved searches, alerts and the e-mail switches. Filters and the panel state are kept in localStorage.

## Client side

- `shared/components/notification-bell`, `features/notifications/notifications-settings`, `notification-feed`, `notification-rules.ts` (`NotificationsSettingsService`, e-mail switches).
- `shared/services/notification.service.ts`: no polling. It loads once, again when the tab becomes visible, and on `refresh()`.

## Server side

| Method and path | What it does |
| --- | --- |
| `GET /api/notifications` | The bell's list |
| `GET /api/notifications/feed?queryId=&kinds=&unread=&offset=` | The page feed, 20 per page, each with its summary |
| `PUT /api/notifications/viewed/:id`, `PUT /api/notifications/all-viewed` | Mark viewed |
| `GET /api/notifications/preferences`, `PUT /api/notifications/preferences` | `mailAlerts`, `mailActivity` |

Notifications are created in the same transaction as the change and double as the e-mail outbox. See [Mail and background jobs](../06-mail-and-background-jobs.md). Notification texts are Hebrew strings built in the services.

## Edge cases and gotchas

- The e-mail switches are disabled when the user has no e-mail address.
- New notifications only appear when the tab becomes visible again or the page reloads.

## Main files

- `summer-client/src/app/features/notifications/*`, `summer-client/src/app/shared/components/notification-bell/*`
- `summer-server/src/notifications/*`, `summer-server/src/summaries/notification-feed.controller.ts`
