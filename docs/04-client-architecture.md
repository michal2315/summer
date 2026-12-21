# Client architecture

`summer-client` is an Angular 19.2 app with standalone components, signals and zone.js, using ng-zorro-antd (Ant Design) for UI components. It is in Hebrew and right to left: `index.html` has `lang="he" dir="rtl"`, the locale is `he`, ng-zorro uses `he_IL`, and every UI string is hard-coded Hebrew in templates and code. There are no translation files.

## Bootstrapping

- `src/main.ts` bootstraps `AppComponent` with `appConfig`.
- `AppComponent` holds the router outlet and global overlays: Alt-key hints, the tour, and the easter-egg flashes.
- `src/app/app.config.ts` provides:
  - the router with component input binding and scroll position restoration;
  - `HttpClient` with three functional interceptors: `authInterceptor` and `errorInterceptor` (`core/http/interceptors.ts`) and `feedbackInterceptor` (`features/pilot-feedback/feedback.interceptor.ts`);
  - `provideFeedback()`, an app initializer that starts pilot-feedback recording when `features.feedback` is on (temporary);
  - Hebrew locale, ng-zorro i18n, icons (`src/app/icons.ts`), message and notification placement, `NzModalService` (not root-provided in ng-zorro 19), and the Quill toolbar.
- There is no custom `ErrorHandler`. HTTP errors are turned into short Hebrew toasts by `errorInterceptor` (per status: 0, 400, 403, 404, 409, 413, others). The `SILENT_ERRORS` context token (`core/http/http-context.ts`) turns toasts off for calls that handle their own errors.

## Routes

Defined in `src/app/routes/app.routes.ts` with lazy child files. All app pages sit under the shell route (`LayoutComponent`), which has the `userGuard`.

| Path | Component | Notes |
| --- | --- | --- |
| `/` | redirect to `/summaries` | |
| `/feed`, `/hierarchy` | redirect to `/summaries` | Old links |
| `/summaries` | `HierarchyPageComponent` | Home page: folder selection, summary list, side panel. [Folders](features/folders.md), [Summaries](features/summaries.md) |
| `/summaries/new` | `CreateSummaryComponent` | `pendingChangesGuard` |
| `/summaries/:id/edit` | `CreateSummaryComponent` | `summaryResolver`, `pendingChangesGuard` |
| `/summaries/:id` | `SummaryPageComponent` | Full page of one summary |
| `/running/:id` | `RunningPageComponent` | [Running summaries](features/running-summaries.md) |
| `/running/:id/s/:sumaroonId` | redirect to `/running/:id` | Old links |
| `/profile/:userId` | `ProfileComponent` | [Profile](features/profile.md) |
| `/notifications` | `NotificationsSettingsComponent` | [Notifications](features/notifications.md) |
| `/notifications/create`, `/notifications/:id/edit` | `CreateNotificationComponent` | Alert editor, `pendingChangesGuard` |
| `/staging` | `StagingPageComponent` | Temporary. [Staging](features/staging.md) |
| `/not-found`, `/server-error`, `/unauthorized`, `/user-not-found`, `**` | `StatusPageComponent` | Status pages with the Summy mascot and a mini game |

Guards are in `core/auth/guards.ts`: `userGuard` (see [Login](01-overview.md#login)) and `pendingChangesGuard`, which asks before leaving a form with unsaved changes. Every page sets a Hebrew title such as `Summer · תמציות`.

The home page keeps its whole state in query parameters: `folderId` (`none` means summaries in no folder), `summaryId` (the open side panel), `runningId`, the search (`q`, `in`, `types`, `colors`, `users`, `labels`, `folders`, `event`, `created`, `sort`, `adv`), `view=table` and `tab`. Links, reloads and back and forward all work.

## The shell

`core/layout/layout.component.ts`: a resizable side nav (`nz-sider`, width stored in localStorage `sideNavWidth`, 220 to 480 px) with the logo, the user card, the staging link, the folder tree, and the tour and helpdesk buttons. After the first render it starts the first-visit tour or shows unseen release notes. It shows the pilot widgets when `features.feedback` is on.

## Folder structure

| Folder | What is in it |
| --- | --- |
| `core/auth` | Auth and user services, guards |
| `core/config` | `APP_CONFIG`: environment merged with `window._env_` |
| `core/http` | Interceptors and HTTP context tokens |
| `core/layout` | Shell and side nav |
| `core/monitoring` | `UserMonitoringService`: posts user actions to `config.userMonitoring` (fire and forget) |
| `core/pages/status-page` | 404, error and other status pages |
| `core/preferences` | `PreferencesService` (stored on the server) |
| `core/storage` | localStorage and sessionStorage wrapper that never throws |
| `features/hierarchy` | Home page, folder tree, folder dialogs, `FolderTreeStore` |
| `features/summaries` | List, card, table, detail, form, search, advanced search, dates, bulk actions, Excel, Word, timeline, Visio |
| `features/running` | Running summary page and sumaroon editor |
| `features/notifications` | Notifications page, alert editor, saved query lists, e-mail switches |
| `features/profile` | Profile page and own-profile shelf: saved searches, user groups, Pouch formats, trash |
| `features/pouch` | Pouch personal Word formats (behind `features.pouch`) |
| `features/staging` | Temporary staging page |
| `features/pilot-feedback` | Temporary pilot feedback |
| `shared/services` | One API service per resource |
| `shared/models` | API types (`index.ts`) and the colour palette (`colors.ts`) |
| `shared/components` | Reusable components: avatar, capsule chips and inputs, skeletons, colour picker, helpdesk, bell, preferences, undo toast, what's new |
| `shared/utils` | Search syntax parser, natural dates, Hebrew text folding, capsule helpers, file saving, summary links |
| `shared/pipes` | Highlight, DOMPurify sanitizing, dates, plain text |
| `shared/tour` | Guided tour |
| `shared/keyboard` | Alt-key shortcuts |
| `shared/easter-eggs` | Mascot, mini game, milestones, flashes, confetti, loading quips |

## State and data

- Components use `OnPush` and signals. RxJS is used for HTTP and event streams.
- Root-provided services hold cached lists as signals and replace an item with what the server returns after each change: `QueryService`, `PouchService`, `UserGroupService`, `FolderTreeStore`, `NotificationService`, `CapsuleService`.
- `SummaryListStore` is provided per page, not at the root.
- Change streams refresh lists without refetching: `SummaryService.changed$`, `removed$`, `restored$`, `stale$`; `FolderService.changed$`; `SumaroonService.changed$`.
- The client only limits actions for the user's convenience. The server checks every request again.
- Heavy dialogs and libraries load on demand to keep the first bundle small: folder dialogs, helpdesk, release notes, Pouch and Tiptap, SheetJS, html2canvas, fflate.

## Look and styles

- `src/theme.less` overrides the ng-zorro theme (primary `#ff4056`, text `#05043d`, radius 8 px, base size 14 px).
- `src/styles.scss` loads Quill's styles and the self-hosted Assistant font from `public/fonts`, "so the app never reaches the internet". `src/styles/` holds design tokens and shared partials.
- `main` has one UI: the v2 features with the original Summer look. A redesigned look was built and then dropped; it is only in git history (branch `v2`, last commit aead00f). Commit 4b07c36 ("v2 features on the original Summer UI") is where the two split.

## Keyboard

Holding Alt shows key badges; Alt+/ lists every shortcut (`shared/keyboard/alt-keys.ts`). Keys use physical key codes so they work with a Hebrew keyboard layout. Examples: Alt+1 home, Alt+2 own profile, Alt+N new summary, Alt+G or `/` search, Alt+X advanced search, Alt+S save search, Alt+A alert, Alt+B bell, Alt+M select mode, Alt+Q tour, Alt+K feedback.

## Build and tests

- `npm start`: `ng serve` on port 81 with `proxy.conf.json` (`/api` to `http://localhost:8080`).
- `npm run build`: production build (`@angular-devkit/build-angular:application`) into `dist/summer-client`. Budgets: initial 1.5 MB warning, 2.5 MB error; component styles 6 kB warning, 12 kB error.
- `npm run test:ci`: Karma and Jasmine, once, in headless Chrome. There is no `karma.conf.js`; the CLI default is used. The 10 spec files test pure logic (search syntax, regex, highlighting, natural dates, query tree, search URL sync, Visio export, Pouch fill, pilot feedback). There are no component tests, and the schematics are set to skip tests.

## Main files

- `summer-client/src/main.ts`, `src/app/app.config.ts`, `src/app/routes/*.ts`
- `src/app/core/layout/layout.component.ts`, `src/app/core/http/interceptors.ts`, `src/app/core/config/app-config.ts`
- `src/environments/*.ts`, `public/env-config.js`, `angular.json`, `proxy.conf.json`
