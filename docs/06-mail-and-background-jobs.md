# Mail and background jobs

The server has two timers, both plain `setInterval` inside the server process. There is no queue, cron or job runner.

![Notification and mail flow](diagrams/mail-flow.png)

## Notifications as an outbox

Notifications are written in the same transaction as the change that causes them (`src/notifications/notifications.service.ts`). Kinds:

| Kind | Caused by |
| --- | --- |
| `tag` | Being tagged on a summary, directly or through a tagged group |
| `comment` | A comment on your summary |
| `mention` | Being mentioned in a comment |
| `follow` | Someone you follow publishes |
| `alert` | A new or edited summary matches a saved search you have an alert on |

One person gets at most one notification per event; if a follow notification and an alert both apply, the alert's mail choices are added to it. When the row is written, the service decides whether it should be mailed now (`mail`) or in the daily digest (`digest`), from the user's switches (`mailActivity`, `mailAlerts`) and the alert's choices (`isMail`, `isDigest`). Those flags are the outbox. Bulk actions and Excel imports create no notifications.

## MailWorker

`src/notifications/mail-worker.ts` starts when the app starts and runs every `MAIL_POLL_SECONDS` (30; 0 turns it off). Each run:

1. claims up to 100 rows flagged `mail` with `FOR UPDATE SKIP LOCKED` and clears the flag before sending, so several server instances never send the same mail;
2. re-checks that the recipient still has an address and may still see the summary;
3. sends; a failure puts the row back, up to 5 attempts;
4. after `DIGEST_HOUR` (8) in `APP_TIMEZONE`, sends each user one digest of their `digest` rows, grouped by alert.

Delivery is at most once: a crash between claiming and sending loses those mails. A run that overlaps the previous one is skipped.

## Transports

`src/notifications/mailer.ts`:

| `MAIL_TRANSPORT` | What happens |
| --- | --- |
| `log` (default) | The mail is written to the log (context `Mail`), the last 200 are kept in memory, and with `MAIL_PREVIEW_DIR` each is also saved as an HTML file |
| `smtp` | nodemailer with `SMTP_URL` |
| `graph` | Microsoft Graph `sendMail` as the `MAIL_FROM` mailbox, with an Entra app (client credentials, `Mail.Send`) |

With `MAIL_REDIRECT_TO`, every mail goes to that address and the subject names the real recipient. `npm run mail:test -- [to]` sends a sample mail through the configured transport.

## Templates

`summer-server/mail/`: `layout.html` (one right-to-left Hebrew layout), `summary-card.html`, `comment.html`, `alert.html` and `summer-logo.png` (attached inline as `cid:summer-logo`). `src/notifications/mail-templates.ts` renders them: `{{x}}` is escaped, `{{{x}}}` is raw, an unknown variable throws. The folder must ship next to `dist/`. Links point at `APP_URL`.

## TrashPurger

`src/summaries/trash-purger.ts` runs at startup and every hour. It deletes summaries that have been in the trash for 30 days or more, with their upload folders.

## Main files

- `summer-server/src/notifications/notifications.service.ts`, `mail-worker.ts`, `mailer.ts`, `mail-templates.ts`, `alert-explain.ts`
- `summer-server/mail/*`
- `summer-server/src/summaries/trash-purger.ts`
