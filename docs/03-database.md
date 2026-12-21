# Database

PostgreSQL 17, accessed with Drizzle ORM (`snake_case` column names). The schema is TypeScript in `summer-server/src/database/schema`, and the SQL migrations are in `summer-server/drizzle`.

![Main tables](diagrams/database.png)

`presentation/uml/summer-v2-db.svg` is a full diagram of all tables and foreign keys, drawn by `presentation/uml/build.mjs`.

## Tables

44 tables in these groups:

| Group | Tables | Schema file |
| --- | --- | --- |
| Users and catalog | `users`, `permissions`, `fields`, `content_types`, `content_type_fields`, `labels` | `users.ts`, `catalog.ts` |
| Summaries | `summaries`, `summary_permissions`, `summary_editors`, `summary_labels`, `summary_fields`, `summary_tagged_users`, `summary_tagged_permissions`, `summary_seen`, `summary_files`, `comments`, `sumaroons` | `summaries.ts` |
| Folders | `folders`, `folder_permissions`, `folder_editors`, `folder_summaries`, `legacy_collections`, `legacy_releases` | `folders.ts` |
| Per-user state | `user_follows`, `user_fav_summaries`, `user_pinned_labels`, `user_fav_labels`, `user_pinned_permissions`, `user_pinned_users`, `summary_templates`, `whats_new_seen` | `user-state.ts` |
| Saved searches | `queries`, `query_alerts`, `query_alert_hits` | `queries.ts` |
| User groups | `user_groups`, `user_group_users`, `user_group_permissions` | `user-groups.ts` |
| Notifications | `notifications` | `notifications.ts` |
| Pouch | `pouch_formats`, `pouch_format_members` | `pouch.ts` |
| Pilot (temporary) | `pilot_feedback`, `pilot_signals`, `pilot_reactions`, `pilot_survey_responses` | `pilot-feedback.ts` |

Key columns:

- `summaries`: title, `content_html` and `content_text`, `notes_html` and `notes_text`, department, `content_type_id`, `is_draft`, `event_date` and `event_has_time`, colour, `timeline_title`, `kind` (`summary` or `running`), `range_start` and `range_end` (running only, enforced by a check), `created_by`, `version`, and `deleted_at` / `deleted_by` for the trash. Text columns are kept next to HTML ones for search.
- `sumaroons`: `running_summary_id`, `date`, `link`, `content_html` and `content_text`, `created_by`.
- `folders`: name, `parent_id` (self reference, cascade), `created_by`, `version`, `is_legacy_root` (at most one row). `folder_summaries` has the key (`summary_id`, `folder_id`), so a summary can be in many folders.
- `notifications`: recipient, summary, text, `kind` (`alert`, `comment`, `mention`, `tag`, `follow`), optional `alert_id` and `comment_id`, `viewed_at`, and the outbox flags `mail`, `digest`, `mail_attempts`.
- `queries`: owner, name, `kind` (`simple` or `advanced`), `search` (JSONB), `is_favorite`, `is_shared`. `query_alerts` holds each user's alert on a query; `query_alert_hits` records which summaries an alert already reported.
- `users`: username, full name, department, e-mail, `is_system`, `is_active`, the two mail switches, `preferences` (JSONB).
- `summary_templates.data` is JSONB with no foreign keys; stale references are dropped when read.

Ids are UUIDs (`gen_random_uuid()`); timestamps are `timestamptz` (`schema/columns.ts`). Relations for Drizzle's relational queries are in `schema/relations.ts`.

Database-level rules are triggers in the migrations: a published summary and every folder need at least one row in `summary_permissions` or `folder_permissions` (deferred constraint triggers, `0002`, `0004`, updated in `0006`, `0023`, `0027`), and sumaroons must fit their running summary's range (`0027`).

## Migrations

31 migrations, `0000_extensions.sql` to `0030_summaries_trash.sql`, with Drizzle's journal and snapshots in `drizzle/meta`. Milestones in their history:

| Migration | Change |
| --- | --- |
| `0010` | Dropped `pg_trgm`; search uses `ILIKE` substring matching |
| `0013` | Dropped collections and their data |
| `0014` | Folders can move (dropped the "parent is fixed" trigger) |
| `0016` | A summary can be in several folders |
| `0020`, `0021` | Notification rules and saved searches replaced by queries and alerts |
| `0023` | Legacy root and staging |
| `0027` | Sumaroons moved out of `summaries` into their own table |
| `0028`, `0029` | Pilot feedback tables |
| `0030` | Trash (`deleted_at`) |

Workflow:

1. Change the schema in `src/database/schema`.
2. `npm run db:generate` (drizzle-kit, config in `drizzle.config.ts`) writes a new SQL file. Hand-written SQL (triggers) goes in migrations too.
3. `npm run db:migrate`, or start the server with `DB_MIGRATE_ON_START=true`.

The `drizzle/` folder must ship next to `dist/`.

## Local databases

- `npm run db` (`scripts/dev-db.mjs`) starts PostgreSQL 17 from the `embedded-postgres` npm package, with data in `.data/pg`, user, password, port (5433) and database name taken from `DATABASE_URL`, and an ICU locale so `ILIKE` handles Unicode. It creates the database if missing. Ctrl+C stops it.
- `npm run db:seed` runs the migrations, then wipes every application table and loads deterministic fixtures (`src/database/seed`). Refused in production.
- `npm run db:seed:load` creates `summer_load` (or `LOAD_DATABASE_URL`) on the same server and fills it with about 4000 random summaries, 40 running summaries and nested folders. `npm run start:load` runs the server against it.
- Jest starts its own embedded PostgreSQL on port 5434 with data in `.data/pg-test`.

## Main files

- `summer-server/src/database/schema/*.ts`, `client.ts`, `database.module.ts`, `database.service.ts`
- `summer-server/drizzle/*.sql`, `drizzle.config.ts`
- `summer-server/scripts/dev-db.mjs`, `src/database/cli/*.ts`, `src/database/seed/*.ts`
