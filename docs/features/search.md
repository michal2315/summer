# Search

## What it does

Every summary list has a search box with its own syntax, an advanced query builder and a date filter. Results are highlighted, and the list shows where each summary matched.

![Search request flow](../diagrams/search-sequence.png)

## How the user reaches it

The search box sits in the top bar of every summary list (home page, profiles). Shortcuts: Alt+G or `/` to focus, Alt+X for advanced search, Alt+Shift+X to clear, Alt+S to save, Alt+A to set an alert, Alt+C to copy a link. The whole search lives in the URL.

## Search box syntax

Parsed in the client by `shared/utils/search-syntax.ts` and on the server by `parseQuery` in `src/summaries/summary-search.ts`. The two must stay in step.

- A plain word matches as a substring anywhere; `"quoted"` matches a whole word or phrase.
- And, or, not: `וגם`, `גם`, `and`; `או`, `or`; `לא`, `ולא`, `בלי`, `ובלי`, `not`. And binds tighter than or; terms next to each other are joined with and.
- `@username`: by this author.
- `:field:value`, with `_` for spaces; the value may be `"a phrase"` or `/regex/`. Fields: `כותרת`/title, `סוג`/type, `כותב`/author, `תווית`/label, `צבע`/color (Hebrew colour names), `תוכן`/content, `הערות`/notes, `תגובות`/comments.
- `/regex/`: case-insensitive, spaces allowed. The server checks it with `pgRegex` (`src/common/sql.ts`) before giving it to PostgreSQL.
- `#capsule`: a capsule, a named word list from the capsules service, where each word must appear, must not appear, or may appear.
- `$name`: runs one of the user's saved searches, only when it is alone in the box.

As soon as an operator or sigil is typed, the client puts an invisible mark character (U+2063) on it. Backspace right after removes the mark, and the word is searched as plain text. The cheat sheet is the `SHORTCUTS` array in `summary-search.component.ts`.

## Advanced search and dates

- `features/summaries/advanced-search` and `query-tree.ts`: and/or groups of conditions (depth up to 3 in the client; the server allows up to 4 levels and 30 conditions), read back as a sentence, with a live count from `GET /api/summary/count`. Fields: text, title, content, notes, comments, labels, author, content type, folder, colour, event date, creation date, and the catalog's custom fields. Sent as `query` (URL `adv`) and joined with the box text by and.
- `search-dates` and `date-range-panel`: a calendar range or words, on the event date or the writing date. `shared/utils/natural-dates.ts` (`parseDateRange`) understands Hebrew and English: today, yesterday, this week, last month, month names, years, `d/m/yyyy`, "last N days", "from ... to", "since ...", "until ...", with Hebrew prefix letters (במרץ, מינואר). Weeks start on Sunday.

## Client side

- `features/summaries/summary-search/summary-search.component.ts`, `advanced-search/*`, `search-dates/*`, `search-query.ts` (search to and from URL parameters).
- `shared/services/search-history.service.ts`: the last 20 searches in localStorage `previousSearches`.
- Highlighting: `shared/pipes/highlight.ts`, with Hebrew-aware `\b` and `\w`, and `shared/utils/fold.ts` (Hebrew final letters folded).

## Server side

The search is part of `GET /api/summary/user/:userId` (and `/count`, `/access-stats`, and the exports). `src/summaries/summary-search.ts` holds the zod schema and the parser. Matching uses `ILIKE` substring search on the stored plain text, with Hebrew final-letter folding (`foldText` in `src/common/sql.ts`); `pg_trgm` was dropped in migration `0010`. There is no Elasticsearch: the design handoff planned it as a later search layer, and none exists in the code. Date filters are applied in `APP_TIMEZONE`.

Capsules come from `GET /api/capsules`, served by `MockCapsuleProvider` today (see [Server architecture](../02-server-architecture.md#stand-ins-and-placeholders)).

## Edge cases and gotchas

- Search does not check folder visibility: picking a folder searches its whole subtree.
- `DECISIONS.md` lists search semantics (niqqud, relevance) as open for product.

## Main files

- `summer-client/src/app/shared/utils/search-syntax.ts`, `natural-dates.ts`, `fold.ts`
- `summer-client/src/app/features/summaries/summary-search/*`, `advanced-search/*`, `search-dates/*`
- `summer-server/src/summaries/summary-search.ts`, `summer-server/src/common/sql.ts`
