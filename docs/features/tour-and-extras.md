# Tour, help and extras

## Guided tour

`shared/tour`. The "סיור ועזרה" (tour and help) button at the bottom of the side nav (Alt+Q) opens a hub with release notes and the tours. On a first visit the full tour (about 3 minutes: folders, staging, search, running summaries, Pouch) starts by itself. Other topics: basics, more search, select mode, notifications, personal, keys. Every step is in `tour-spec.ts`; steps skip themselves when they do not apply, and steps added in the last 30 days get a "new" badge. Seen state is in localStorage (`tour.done`, `tour.seen`).

## What's new

`shared/components/whats-new.ts` and `whats-new-modal`. `GET /api/whats-new` says which release notes the user has not acknowledged; the notes are HTML files in `summer-client/public/whats-new/<version>.html`; `POST /api/whats-new/acknowledge` marks one read. A new release needs an entry in both `RELEASES` (`summer-server/src/whats-new/whats-new.module.ts`) and the `public/whats-new` folder. Shown once per release, unless the first-visit tour runs instead.

## Helpdesk

`shared/components/helpdesk-modal`: the side-nav button "פנייה לצוות סאני" (contact the team) opens links to `config.helpdeskUrl` and `config.suggestionsUrl`, and shows a phone extension. Empty URLs disable the button. Status pages offer a `mailto:` to `config.usersMail`.

## User monitoring

`core/monitoring/user-monitoring.service.ts` posts user actions to `config.userMonitoring`, fire and forget. Empty turns it off.

## Easter eggs

`shared/easter-eggs`:

- Searching for exactly `summer`/`סאמר`, `tavor`/`תבור`, `tomer`/`תומר` or `coral`/`קורל` plays a short full-screen animation.
- The browser tab title changes while the user is on another tab.
- Summy, the mascot, appears in many moods on empty, error and loading states.
- The 404 and error pages have a canvas jump game (best score in localStorage `summyRunnerBest`).
- Rotating Hebrew lines under loading skeletons.
- Milestones and confetti on profiles (see [Profile](profile.md)).

## Main files

- `summer-client/src/app/shared/tour/*`, `shared/components/whats-new*`, `shared/components/helpdesk-modal/*`, `shared/easter-eggs/*`, `core/monitoring/*`
- `summer-server/src/whats-new/whats-new.module.ts`
