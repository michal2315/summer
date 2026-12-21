# Summer developer handover

Summer is a Hebrew, right-to-left web app where people write, file, search and follow summaries: regular summaries and running summaries made of dated entries (sumaroons), organised in a folder tree, with a rich search syntax, saved searches with alerts and e-mail, comments and notifications, and exports to Excel, Word, timelines and Visio. It is an Angular 19 client (`summer-client`) and a NestJS 11 API on PostgreSQL 17 (`summer-server`), plus `summer-mcp`, an MCP server that lets AI assistants use Summer's API as tools.

These pages describe the code on `main` as of 2026-12-21. Paths are relative to the repo root unless a page says otherwise. They cover `summer-client`, `summer-server` and `summer-mcp`, plus a short page on `pilot-feedback-viewer`. They do not cover `summer-e2e` or `presentation`.

`docs/hierarchy-api.md` was already in this folder; it is an earlier note on the folder API and is partly out of date (see [Folders](features/folders.md)). The new pages sit beside it.

## Pages

General:

- [Overview](01-overview.md): what it does, architecture, stack, layout, install and run, configuration, deployment, data flow, Login, Permissions
- [Server architecture](02-server-architecture.md): modules, conventions, every endpoint
- [Database](03-database.md): tables, migrations, local databases
- [Client architecture](04-client-architecture.md): routes, shell, state, styles, keyboard
- [API contract](05-api-contract.md): the copied types and other hand-kept sync points
- [Mail and background jobs](06-mail-and-background-jobs.md)
- [summer-mcp](07-summer-mcp.md)
- [pilot-feedback-viewer](pilot-feedback-viewer.md)

Features:

- [Summaries](features/summaries.md)
- [Running summaries and sumaroons](features/running-summaries.md)
- [Folders (the home page)](features/folders.md)
- [Search](features/search.md)
- [Saved searches and alerts](features/saved-searches-and-alerts.md)
- [Notifications](features/notifications.md)
- [Profile, people and preferences](features/profile.md)
- [Exports and imports](features/exports.md)
- [Staging (old Summer collections)](features/staging.md)
- [Pilot feedback (temporary)](features/pilot-feedback.md)
- [Tour, help and extras](features/tour-and-extras.md)

Decisions:

- [Design decisions](decisions.md)

Diagrams are in `diagrams/` as Mermaid source (`.mmd`), SVG and PNG. The pages embed the PNGs. To redraw one, edit the `.mmd` file and run `npx -y @mermaid-js/mermaid-cli -i x.mmd -o x.png -b white -s 2`.

The whole set is also available as one document: [Summer Handover.docx](Summer%20Handover.docx) and [Summer Handover.pdf](Summer%20Handover.pdf).

## Importing into Confluence

The pages are plain Markdown with relative links. Import the `.md` files and upload the PNGs from `diagrams/` as attachments; images are referenced as `diagrams/<name>.png`.

## Open questions for Michal

- TODO(Michal): the handover brief calls this app "SummerAIUI, an AI summaries app", but nothing named SummerAIUI and no AI feature exists on `main`. Is there an AI part that lives elsewhere? ([Overview](01-overview.md))
- TODO(Michal): the brief names a "summer description" as a source. No file of that name exists in the repo or its branches. Where is it?
- TODO(Michal): `summer-server/.env` and `summer-mcp/.env` are tracked in git, with values for secret-type variables. Were these ever real credentials, and should the files be untracked? ([Overview](01-overview.md))
- TODO(Michal): how and where are summer-client and summer-server deployed? The repo has no Dockerfile, manifests or CI. ([Overview](01-overview.md))
- TODO(Michal): `env-config.js` refers to an `env.sh` run at container start. Where does it live? ([Overview](01-overview.md))
- TODO(Michal): do the server e2e tests pass on `main`? Several call endpoints that no longer exist. ([Overview](01-overview.md))
- TODO(Michal): what is the real capsules service (address, API)? ([Server architecture](02-server-architecture.md))
- TODO(Michal): how will old-Summer data and collections be imported into the legacy root? There is no importer, only demo data. ([Server architecture](02-server-architecture.md), [Staging](features/staging.md), [Decisions](decisions.md))
- TODO(Michal): where is the "spec" that code comments cite by section (§8, §9.2, §10.12, ...)? ([API contract](05-api-contract.md))
- TODO(Michal): `DECISIONS.md` F3 and F5 (one folder per summary, folders cannot move) are out of date. Update them? ([Decisions](decisions.md))
- TODO(Michal): why did sumaroons move to their own table, against the handoff? ([Decisions](decisions.md))
- TODO(Michal): is Elasticsearch still planned, or is PostgreSQL search the decision? ([Decisions](decisions.md))
- TODO(Michal): when does the pilot feedback code come out, and what happens to the `pilot_*` data, which includes raw credentials from bug reports? ([Decisions](decisions.md))
- Login and Permissions sections: to be filled in by Michal. ([Overview](01-overview.md), [Summaries](features/summaries.md), [Folders](features/folders.md), [Staging](features/staging.md))
