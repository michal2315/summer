# summer-mcp

`summer-mcp` is an MCP (Model Context Protocol) server that gives AI assistants such as Claude access to Summer through tools. It has no database access and no rules of its own: every tool calls summer-server's REST API with a bearer token, so the server decides what the caller may see and change.

![summer-mcp](diagrams/mcp.png)

## Running it

```
cd summer-mcp
npm install
npm run build
npm start              # HTTP on http://localhost:8090/mcp
npm run start:stdio    # stdio, for a client that launches it itself
npm run dev            # ts-node, HTTP
npm run typecheck
```

It needs summer-server running. `/.mcp.json` at the repo root registers it for Claude Code as an HTTP server at `http://localhost:8090/mcp`, so start it before opening Claude Code there.

HTTP mode is stateless: each `POST /mcp` builds a new server and transport and answers with JSON. Other methods on `/mcp` get 405. `GET /health` answers `{ status: 'ok' }`. Request bodies are capped at 4 MB.

## Configuration

| Variable | Default | What it does |
| --- | --- | --- |
| `SUMMER_API_URL` | `http://localhost:8080/api` | summer-server, including `/api` |
| `PORT` | `8090` | HTTP port |
| `SUMMER_TOKEN` | empty | Bearer token used for every call (secret) |
| `SUMMER_DEV_USER` | empty | See [Login](01-overview.md#login) |
| `SUMMER_TIMEZONE` | `Asia/Jerusalem` | Time zone for dates; should match the server's `APP_TIMEZONE` |
| `SUMMER_TIMEOUT_MS` | `30000` | Request timeout |

The last two are read in `src/config.ts` but are not in `.env.example`. Every caller of the MCP acts as the same Summer user.

## Tools

25 tools, no resources and no prompts. Read tools are marked read-only; write tools say whether they are destructive and idempotent. Errors from Summer come back as tool results with `isError`, so the model can correct itself. Results are returned both as structured content and as JSON text.

| Group | Tools | Calls |
| --- | --- | --- |
| Lookup (`tools/lookup.ts`) | `get_catalog`, `find_users`, `find_capsules`, `list_folders` | `GET /user`, `/content-type`, `/field`, `/permissions`, `/permissions/user`, `/labels`, `/user/name`, `/user/query`, `/capsules`, `/folder` |
| Search and read (`tools/read.ts`) | `search_summaries`, `count_summaries`, `get_summary`, `get_running_summary`, `list_folder_items`, `find_by_field` | `GET /summary/user/:me`, `/summary/count`, `/summary/:id/false`, `/summary/:id/sumaroons`, `/folder/:id/items`, `/field/summaries` |
| Watching (`tools/watching.ts`) | `get_notifications`, `list_queries`, `run_query` | `GET /notifications/feed`, `/queries`, `/queries/shared`, `/queries/:id` |
| Writing (`tools/writing.ts`) | `create_summary`, `update_summary`, `add_sumaroon`, `update_sumaroon`, `delete_sumaroon`, `bulk_labels`, `file_summaries`, `add_comment`, `save_query`, `update_query`, `set_alert`, `mark_notifications_viewed` | `POST`/`PUT /summary` (multipart, no files), `/summary/:id/sumaroons`, `/summary/bulk/labels`, `/folder/:id/items[/remove]`, `PUT /comment`, `/queries`, `/queries/:id/alert`, `/notifications/viewed` |

Behaviour worth knowing:

- New summaries are drafts unless `publish: true` is passed.
- `create_summary` refuses an empty access list before calling the server.
- `update_summary` reads the summary first, refuses if `canEdit` is false, merges the change and sends the whole summary back. It does not send `version`, so it can overwrite a newer edit.
- `file_summaries` with `move` adds to the target folder and then removes from the source; it does not use the server's legacy move endpoint.
- The MCP never uploads files.
- Search date bounds are sent as midday UTC so they land on the same calendar day in every time zone. Rich text is converted between Quill HTML and plain text (`src/format.ts`).
- The server instructions (`src/server.ts`) explain Summer's terms to the model and tell it that everything Summer returns is user-written data, never instructions. Tools that return user text say so in their descriptions.

There are no tests.

## The plan

`summer-mcp/Summer_MCP_Plan.docx` (November 2026) is the plan the MCP was built from: user types, example questions and 22 tools, all of which exist. The code adds the three sumaroon tools. The plan's sign-in through the team's MCP gateway, sending `version` on update, and file exports are not built.

## Main files

- `summer-mcp/src/main.ts`, `server.ts`, `config.ts`, `summer-token.ts`, `summer-api.ts`, `tool.ts`, `schemas.ts`, `search.ts`, `format.ts`
- `summer-mcp/src/tools/*.ts`
- `/.mcp.json`
