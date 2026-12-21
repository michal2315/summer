# Exports and imports

## What it does

Selected summaries, or all results of the current search, can be exported to Excel, to a Word table, to a timeline (image, text or Visio) or to a personal Word format (Pouch). Summaries can be imported from Excel.

## How the user reaches it

- Select mode (Alt+M) on a summary list, then the export menu in the actions bar. With nothing selected, the export takes every result of the current search, up to `config.maxToExport` (500).
- The home page toolbar's Excel menu: upload Excel, and download an empty template for a content type.
- Pouch formats: the export menu ("פורמט חדש..." for a new one) and the profile shelf.

## Excel

- Export: `POST /api/summary/download/excel` (`excel.service.ts`, SheetJS). A right-to-left sheet with Hebrew headers; a running summary adds a row per sumaroon. Capped by `EXPORT_MAX` on the server. Saved as `summer-YYYY-MM-DD.xlsx`.
- Template: `POST /api/summary/download/template`.
- Import: `features/summaries/excel/upload-excel-wizard` in three steps: file and scope (content type, folder, access), column-to-field mapping (guessed automatically), preview. The file is read in the browser with SheetJS (loaded on demand), then sent to `POST /api/summary/upload/excel` with `headersMap`. The server imports all rows in one transaction or none, up to `IMPORT_MAX_ROWS`, and sends no notifications.

## Word table

`features/summaries/word/export-word-modal`: the same rows as Excel, plus the user's own title, introduction and closing text. `POST /api/summary/download/word` (`word.service.ts`, the `docx` library) returns a landscape, right-to-left document.

## Timeline and Visio

`features/summaries/timeline/timeline-modal`: a horizontal timeline of the selected summaries by event or creation date. You can add a quick new summary or a custom event (not saved) and filter by date. Export to PNG or JPEG (html2canvas), text, or Visio `.vsdx`, which is built in the browser (`timeline-vsdx.ts`, zipped with fflate). The timeline title is saved with `PUT /api/summary/updateTimelineTitle`.

## Pouch (personal Word formats)

Behind `features.pouch`: off in production builds, on in development, and can be switched at runtime through `env-config.js`.

- A Pouch format is a Tiptap rich document with field placeholders. Mode `perSummary` repeats a block per summary between a fixed start and end; mode `combined` lists every summary's value in each field. Page orientation and margins are part of the format.
- Formats can be shared with people as viewers or editors, or with everyone; shared formats can be copied.
- Client: `features/pouch` (editor with a Word-like ribbon, field sidebar, ready-made blocks, `pouch-fill.ts` to fill a document, `quill-html.ts` to convert Quill HTML), `pouch-launcher.service.ts`, `shared/services/pouch.service.ts`.
- Server: `src/pouch` (`pouch-doc.ts` checks the Tiptap JSON, `pouch-docx.ts` renders it to Word, right to left). `POST /api/summary/export/data` returns up to 500 summaries as JSON to fill in; `POST /api/pouch-formats/docx` turns the filled document into `.docx`. These routes take bodies up to 25 MB.
- The client inlines remote images as data URLs before export, because the server only embeds data URLs.
- Limits: 100 formats per owner, 100 members per format.

## Main files

- `summer-client/src/app/features/summaries/excel/*`, `word/*`, `timeline/*`, `summary-actions-bar/*`
- `summer-client/src/app/features/pouch/*`
- `summer-server/src/summaries/excel.service.ts`, `word.service.ts`; `summer-server/src/pouch/*`
