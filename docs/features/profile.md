# Profile, people and preferences

## What it does

Each user has a profile page with their summaries. On someone else's profile you can follow them (you are told when they publish) and pin them (they come first when you tag or mention people). On your own profile there is a shelf with your saved searches, user groups, Pouch formats and trash. Milestones (badges) show what an author has achieved. Preferences follow the user across machines.

## How the user reaches it

- `/profile/:userId`, from the side-nav user card (Alt+2) and from authors' names and avatars. An unknown user goes to `/user-not-found`.
- Preferences: the gear button next to the bell.

## Client side

- `features/profile/profile.component.ts`: header (avatar, name, department), follow and pin buttons, the trophy toggle for milestones, and a summary browser with that user's summaries (tabs only on your own profile).
- `profile-shelf`: tabs for saved searches, user groups, Pouch formats (only with `features.pouch`) and the trash ("נמחקו"). Tab and collapsed state in localStorage `profileShelf`.
- `trash` and `deleted-preview`: summaries you wrote or could edit, deleted in the last 30 days, with a read-only preview and restore.
- `user-groups`, `shared-user-groups`, `user-group-editor`: user groups are named sets of people and groups. Picking one in a tag field tags them all; the contents of a tag field can be saved as a new user group. Groups can be favourites or shared, and shared groups can be copied.
- `shared/components/preferences`: `folderSearch` (`keep` or `reset`, default `reset`) and `dates` (`relative` or `exact`, default `exact`). Defaults in `core/preferences/preferences.service.ts`.
- Services: `core/auth/user.service.ts`, `shared/services/user-group.service.ts`.

## Server side

`src/users` and `src/user-groups`, `src/milestones`. Endpoints: see [Server architecture](../02-server-architecture.md#users-srcusers).

- Every user mutation returns the refreshed user.
- User groups: at most 100 per owner, unique names, at least one member, only the owner changes them.
- Milestones: `GET /api/milestones/:userId` returns the ids of the 15 milestones the author earned, from one SQL query over their published summaries (`milestones.repository.ts`). Names and pictures are in the client (`shared/easter-eggs/milestones`). Earning a new one on your own profile shows confetti once.

## Main files

- `summer-client/src/app/features/profile/*`, `summer-client/src/app/core/preferences/*`
- `summer-server/src/users/*`, `summer-server/src/user-groups/*`, `summer-server/src/milestones/*`
