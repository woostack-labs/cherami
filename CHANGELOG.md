# Changelog

All notable changes to Cher Ami. Versions follow [Semantic Versioning](https://semver.org/); each release is a `vX.Y.Z` tag that hosts install with `pnpm add github:woostack-labs/cherami#vX.Y.Z`. To release, rename `Unreleased` to the version and date (`## [0.1.0] - 2027-01-15`), merge that to main, and run `pnpm release` (see the README).

## [0.11.1] - 2026-12-26

The board now fits a phone with large text. In current browsers, the header no longer runs off the screen, headings are no longer cut off, and a placeholder that doesn't fit isn't shown half. Install it with `pnpm add github:woostack-labs/cherami#v0.11.1`.

Boards on 0.11.0 need no config change, and there's no new migration.

At normal text size, a board with a short name and without its own theme or CSS looks the same as before. You may notice a difference if yours has one of these:

- **A long board name.** Beside a logo, a name that doesn't fit whole now gives way to the logo, on a computer too. It used to end in "…", and could push the account off the page. When the link back to your app repeats the name, as `cherami init` writes it, this starts at about 25 characters on a computer and sooner on a phone. Without a logo, the name still ends in "…", a little earlier than before.
- **`--ca-size-avatar` below 24px.** The circle with the initials no longer gets that small at the default text size.
- **`--ca-font-size-xs` above 13px.** That circle gets larger with it.
- **`::before` or `::after` on a heading**, such as `board-title`. It gets a line of its own.

### Upgrade from 0.11.0

1. Install the new tag in the board. In the board's folder, `pnpm exec cherami upgrade` does it; by hand, it's `pnpm add github:woostack-labs/cherami#v0.11.1`. Your app's server can stay on 0.11.0: `cherami/host` hasn't changed.
2. Deploy the board: `pnpm run deploy` on Cloudflare Workers, or `pnpm exec wrangler deploy` without the script `cherami init` writes. On a Node server, run `pnpm exec cherami build`, then restart it. On Vercel, the build command does the rest.
3. Check the live board, in its folder: `pnpm exec cherami check <board url>`.

A board on 0.10.0 can come straight to 0.11.1 with the same steps. Read the notes under 0.11.0 first: with OpenID Connect, the upgrade signs some people out. A board on 0.5.0 to 0.9.0 also has migrations to apply before it deploys, so follow the steps under 0.10.0 with the new tag.

To go back, redeploy 0.11.0; the database needs no change.

### Fixed

- The header and the New post sheet fit a phone with large text ([#129](https://github.com/woostack-labs/cherami/issues/129)):
  - Beside a logo, a board name that doesn't fit whole ends in "…", as before, while there's room for about 8 of its letters. With less room, only the logo is shown. Without a logo, the name always stays. Screen readers always read it whole.
  - The label beside the name is shown only when it fits whole too, so it no longer takes room from the name.
  - The account and the link back to your app stay on the page. If hiding the label and shortening the board's name isn't enough, the link's text ends in "…", and then the signed-in person's name.
  - The circle with the initials grows with the text. It's never smaller than its letters need, so `--ca-size-avatar` below 24px no longer makes it smaller at the default text size, and `--ca-font-size-xs` above 13px makes it larger.
  - The title's placeholder is shown only when it fits whole.

  The placeholder is still cut off in a browser without scroll-driven animations, and in forced colours, such as Windows contrast themes.

  If your own CSS styles these parts: the board now uses `::before` on `brand-name` and `brand-label`, `white-space: normal` no longer gives a long name a second line, and a `gap` on `brand` adds to the new 8px margins beside the name. A background on `brand-label` can stay when there's too little room for the label itself. Font size, line height and padding work as before. To size the name, set `--ca-font-size-brand`.

- Page headings, a post's title on its own page and the titles of sheets, such as "Suggest an idea", are no longer cut off on a phone with large text ([#131](https://github.com/woostack-labs/cherami/issues/131)). They wrap first. Only when the longest word is wider than the line does the heading get smaller, never below body text, and a word too wide even then breaks. The search field's placeholder is shown only when it fits whole, like the title's. These headings are now grids, so custom CSS that adds `::before` or `::after` to one, such as to `board-title`, gets it on a line of its own.

- The gap between a post's pictures is the same small one for any mix of shapes ([#135](https://github.com/woostack-labs/cherami/issues/135)). Safari 27 left a wide space after each picture. A picture too wide for the row now fits its width, at its own shape, so it's lower than the others. If your own CSS sets a width or height on `post-image`, including a minimum or maximum, the picture's place in the row no longer follows it, so the gaps go wrong. Replace a height with `--ca-image-preview-height` and `--ca-image-preview-height-wide`, and remove a width.

## [0.11.0] - 2026-12-24

A new board with OpenID Connect sign-in no longer needs its config written by hand: `cherami init` writes it, and `cherami check` finds a wrong issuer, or anything else the board would refuse at your provider, before anyone tries to sign in. The [quick start](https://landing.cher-ami.workers.dev/docs/quick-start/) goes from an empty folder to a signed-in post that way. And someone who loses access at your provider can now keep the board for 30 days after their last sign-in at most; before, they kept it for as long as they kept visiting. Install it with `pnpm add github:woostack-labs/cherami#v0.11.0`.

**On an OpenID Connect board, the upgrade signs out everyone who last signed in more than 30 days ago.** They sign in at your provider again and are back. Boards with signed handoffs keep all their sessions, which still renew with use.

Boards on 0.10.0 need no config change, and there's no new migration.

### Upgrade from 0.10.0

1. Install the new tag in the board. In the board's folder, `pnpm exec cherami upgrade` does it; by hand, it's `pnpm add github:woostack-labs/cherami#v0.11.0`. Your app's server can stay on 0.10.0: `cherami/host` hasn't changed.
2. Deploy the board.

   On Cloudflare Workers, in the board's folder:

   ```sh
   pnpm run deploy
   ```

   (Without the script `cherami init` writes, it's `pnpm exec wrangler deploy`.)

   On a Node server, rebuild, then restart it:

   ```sh
   pnpm exec cherami build
   ```

   On Vercel, deploy: the build command does the rest.

3. Check the live board, in its folder: `pnpm exec cherami check <board url>`. With OpenID Connect, it now reads your provider's settings too.

A board on 0.5.0 or later can come straight to 0.11.0, but has migrations to apply before it deploys. Follow the steps under 0.10.0 with the new tag, and read the upgrade notes of the versions in between.

To go back, redeploy 0.10.0; the database needs no change. On an OpenID Connect board, 0.10.0 accepts the older sessions again until they expire, and renews them while people visit, so someone who lost access at your provider can be back on the board without signing in. To prevent that, first run `DELETE FROM sessions` on the board's database. It signs everyone out.

#### If you wrote your own adapter

Nothing is needed. With your own database adapter and `oidc`, have `findSession` return the new optional `createdAt`, the time the session was saved. Without it, sessions 0.10.0 already renewed end when they expire, at most 30 days after the upgrade.

### Added

- **OpenID Connect in `cherami init`.** `init` offers it first when it asks how people sign in, and takes `--oidc-issuer`, `--oidc-client-id`, and `--oidc-approved-subject` or `--oidc-eligibility-claim`. It writes a working `oidc` section, and prints the redirect URL to register and where to put the client secret, which it never asks for. The options you use now work as before, and `--yes` still sets up signed handoffs. ([#110](https://github.com/woostack-labs/cherami/issues/110))
- **OpenID Connect in `cherami check`.** In the board's folder, it now reads the provider's settings and keys as the board does, without signing anyone in. It names a wrong issuer, a provider it can't reach, and anything the board would refuse, and says what only a real sign-in can test. ([#110](https://github.com/woostack-labs/cherami/issues/110))
- For code beyond the config, new and optional: `SessionRecord.createdAt`.

### Changed

- **OpenID Connect sessions end 30 days after sign-in.** They used to renew while the person kept visiting. Now the board shows its sign-in page when they end, also while someone is using it, and the text of a post or comment they were writing comes back once they sign in again. ([#111](https://github.com/woostack-labs/cherami/issues/111))

### Fixed

- In the account menu, the gap between the circle with the initials and the name is 12px by default, not 24px.

## [0.10.0] - 2026-12-24

OpenID Connect sign-in now works on Cloudflare boards made by `cherami init`. On 0.9.0 it failed on every one of them, with any provider, and on a board in your own Worker with a compatibility date before 2026-12-22; boards on Node and Vercel weren't affected. Your app's server can also erase one person and everything of theirs from the board, with the new `erasePerson`; see [Erase a person](https://landing.cher-ami.workers.dev/docs/guides/erase-person/). Install it with `pnpm add github:woostack-labs/cherami#v0.10.0`.

Boards on 0.9.0 need no config change. Every board needs the new migration, `0009_erase_person.sql`, before it deploys, whether or not you erase anyone: signing in reads its tables. Until then `/api/health` reports `database_not_migrated`.

### Upgrade from 0.9.0

1. Install the new tag in the board. In the board's folder, `pnpm exec cherami upgrade` installs it and names the new migration; by hand, it's `pnpm add github:woostack-labs/cherami#v0.10.0`. Your app's server can stay on 0.9.0 unless you want `erasePerson`, which needs `cherami/host` from 0.10.0.
2. Apply the new migration to the deployed database, then deploy. It only adds tables, and leaves your posts, votes, comments and sessions as they are.

   On Cloudflare Workers (D1), in the board's folder:

   ```sh
   pnpm exec wrangler d1 migrations apply DB --remote
   pnpm exec wrangler deploy
   ```

   (`pnpm run deploy`, the script `cherami init` writes, runs both in that order.)

   On a Node server with libSQL, rebuild and migrate, then start the new version. For Turso, use its `libsql://` URL and set `DATABASE_AUTH_TOKEN` too:

   ```sh
   pnpm exec cherami build
   DATABASE_URL=file:board.db pnpm exec cherami migrate
   ```

   On a Node server with Postgres, the same, with the database's own URL:

   ```sh
   pnpm exec cherami build
   DATABASE_URL=postgres://user:password@host:5432/board pnpm exec cherami migrate
   ```

   On Vercel, deploy: the build command runs both.

3. Check the live board: `pnpm exec cherami check <board url>`.

If you added the `fetch_redirect_error` compatibility flag to `wrangler.jsonc` to get OpenID Connect sign-in working, remove it after the upgrade. The board no longer needs it, and once your compatibility date is 2026-12-22 or later, the local Workers runtime reports it as an error.

A board on 0.5.0 or later can come straight to 0.10.0 with the same steps, which apply every migration it's missing. Read the upgrade notes of the versions in between.

To go back, redeploy 0.9.0 and leave the database migrated: 0.9.0 runs on the new tables. If you've erased anyone, first call `erasePerson` again for every erase that threw, until it returns. 0.9.0 can't finish an erase that ended with `erase_incomplete`, so that person's image files stay in your storage until you're back on 0.10.0 and repeat the call. Then wait two and a half minutes after the last erase, because 0.9.0 doesn't check for erased people; the [guide](https://landing.cher-ami.workers.dev/docs/guides/erase-person/#what-goes-and-what-stays) says more. On 0.9.0, a Cloudflare board that uses OpenID Connect needs the `fetch_redirect_error` flag again if its compatibility date is before 2026-12-22.

#### If you wrote your own adapter

Nothing is needed: without the new methods your adapter keeps working, and erasing answers with a clear error. To support erasing, a database adapter adds `erasure` (`ErasureRecords`), on the tables in `0009_erase_person.sql`, and an auth adapter adds `verifyErase`. `verifyHandoff` and `verifyLaunch` then also return `issuedAt`: without it, someone just erased can't sign in again for a few minutes. If your adapters also support `appDetails`, `verifyDraftRegistration` must return `issuedAt` too, or that person can't open a draft for as long, and `stage(draft, credential)` must refuse a person erased at or after `credential.issuedAt`. `databaseContract` in `cherami/testing` checks `erasure` when your adapter has it. [Adapter interfaces](https://landing.cher-ami.workers.dev/docs/reference/adapters/#erasurerecords) says what each must do.

### Fixed

- **OpenID Connect sign-in on Cloudflare boards made by `cherami init`.** The board couldn't reach any provider at the compatibility date `init` writes, or at any other before 2026-12-22 in your own Worker, and its log said `sign-in unavailable (discovery: no error code)`. The board still refuses a redirect from the provider's discovery, key or token address and never follows one. ([#109](https://github.com/woostack-labs/cherami/issues/109))
- **An image upload that is cut off no longer leaves a file without a record.** The board used to store the file first, so one cut off at the wrong moment left a file it could never find or delete. It now records the upload first, and deletes it like any other image that never made it into a post. Files left by older versions stay; [Erase a person](https://landing.cher-ami.workers.dev/docs/guides/erase-person/#image-files-it-can-leave-behind) says how to find them.

### Added

- **Erase a person from the board.** `erasePerson` in `cherami/host`, called on your app's server with the person's user ID, deletes their posts with everything on them, votes, comments, images, sessions and user record. Moderation they did on other people's posts stays, shown as by Admin. It needs signed handoffs, and there's no button for it on the board.
- For code beyond the config, new and optional: `Database.erasure`, `AuthAdapter.verifyErase`, `Handoff.issuedAt`, `Launch.issuedAt` and `DraftRegistration.issuedAt`, and a second argument, `credential`, to `AppDetailsRecords.stage`. New types: `Erasure`, `ErasedPerson`, `ErasureRecords` and `IssuedCredential` from `cherami`, and `ErasePersonOptions` from `cherami/host`.

### Changed

- The board refuses a sign-in whose `hostUserId` is empty.

## [0.9.0] - 2026-12-23

A new web board can sign people in with OpenID Connect, straight from an identity provider, with the new `oidc` config; see [Connect sign-in](https://landing.cher-ami.workers.dev/docs/guides/sign-in/#openid-connect-for-new-web-boards). An app that signs people in to the board itself can open a feedback draft with a few private details, such as its version, that only board admins can read, with the new `appDetails` setting; see [Open a feedback draft with app details](https://landing.cher-ami.workers.dev/docs/guides/feedback-drafts/). Install it with `pnpm add github:woostack-labs/cherami#v0.9.0`.

Boards on 0.8.0 keep working with no config change: with `oidc` and `appDetails` unset, posts, votes, comments, sessions and sign-in through your app work as before. Apply the two new migrations, `0007_private_app_details.sql` and `0008_oidc.sql`, before you deploy.

### Upgrade from 0.8.0

1. Install the new tag in the board. In the board's folder, `pnpm exec cherami upgrade` installs it and names the new migrations; by hand, it's `pnpm add github:woostack-labs/cherami#v0.9.0`. Your app's server can stay on 0.8.0 unless you want `appDetails`, which needs `cherami/host` from 0.9.0.
2. Apply the new migrations to the deployed database, then deploy. Both only add tables, and leave your posts, votes, comments and sessions as they are.

   On Cloudflare Workers (D1), in the board's folder:

   ```sh
   pnpm exec wrangler d1 migrations apply DB --remote
   pnpm exec wrangler deploy
   ```

   (`pnpm run deploy`, the script `cherami init` writes, runs both in that order.)

   On a Node server with libSQL, rebuild and migrate, then start the new version. For Turso, use its `libsql://` URL and set `DATABASE_AUTH_TOKEN` too:

   ```sh
   pnpm exec cherami build
   DATABASE_URL=file:board.db pnpm exec cherami migrate
   ```

   On a Node server with Postgres, the same, with the database's own URL:

   ```sh
   pnpm exec cherami build
   DATABASE_URL=postgres://user:password@host:5432/board pnpm exec cherami migrate
   ```

   On Vercel, deploy: the build command runs both.

3. Check the live board: `pnpm exec cherami check <board url>`.

A board on 0.5.0 or later can come straight to 0.9.0 with the same steps, which also apply `0006_comments.sql` if it's missing. Read the upgrade notes of the versions in between.

To go back, redeploy 0.8.0 and leave the database migrated: 0.8.0 runs on the new tables, and is tested on them with D1, libSQL and Postgres. Don't restore a backup, which would lose everything posted since. A board that uses OpenID Connect shouldn't go below 0.9.0: older versions ignore `oidc`, so nobody could sign in and anyone could read its posts.

#### If you wrote your own adapter

Nothing is needed while `oidc` and `appDetails` are unset.

- **For `appDetails`,** a database adapter adds `appDetails` (`AppDetailsRecords`): `stage`, `claim`, `createPost`, `read`, `check` and `prune`, on the tables in `0007_private_app_details.sql`. An auth adapter adds `verifyDraftRegistration`, and `verifyLaunch` if it has none. For a launch credential with `draft: true`, `verifyLaunch` must also return `draftExpiresAt`: the credential's own expiry in milliseconds, before any clock tolerance. Without it, people are signed in but the draft never opens, and nothing says why. [Adapter interfaces](https://landing.cher-ami.workers.dev/docs/reference/adapters/#private-app-details) says what each must do.
- **For `oidc`,** a database adapter adds `oidc`: `binding`, `bindFresh`, `claimLegacy`, `begin` and `claim`, on the tables in `0008_oidc.sql`. `begin` replaces a browser's earlier sign-in, and `claim` returns and deletes one in a single step, so a callback works once. An auth adapter can't be combined with `oidc`.
- A board that turns either on refuses to start with an adapter that lacks it. `databaseContract` in `cherami/testing` hasn't changed and doesn't check these methods.

#### Type changes, for code beyond the config

- **The resolved `Labels` has 22 new required keys** for app details: `includeAppDetails`, `appDetailsPrivacy`, `seeAppDetails`, `appDetailsTitle`, `appDetailsReview`, `backToDraft`, `removeDetail`, `removeDetailFor`, `detailRemoved`, `removeAllDetails`, `allDetailsRemoved`, `appDetailsExpired`, `appDraftEnded`, `appDetailsCheck`, `appDetailsPostFailed`, `appDraftPostUnknown`, `viewPrivateAppDetails`, `privateAppDetailsTitle`, `sharedAppDetails`, `privateAppDetailsEmpty`, `privateAppDetailsError` and `closeAppDetails`. Breaking only for code that builds a whole `Labels` object, such as a test fixture: add them, or start from `DEFAULT_LABELS`. A config's `labels` takes any of them, all optional.
- New and optional, so existing code compiles: `CheramiConfig.oidc`, `CheramiConfig.appDetails`, `BoardConfig.oidc`, `BoardConfig.appDetails`, `PublicConfig.appDetails`, `PublicConfig.signIn.method` (`"oidc"`), `Database.appDetails`, `Database.oidc`, `AuthAdapter.verifyDraftRegistration` and `Launch.draftExpiresAt`.
- New from `cherami`: the `AppDetail`, `AppDetailsRecords`, `DraftKey` and `DraftRegistration` types.
- New from `cherami/config`: the `OidcConfig` type.
- New from `cherami/host`: `createFeedbackDraftLaunch` and the `AppDetail` and `FeedbackDraftLaunchOptions` types.
- Nothing else changed: `cherami/node`, `cherami/vercel`, `cherami/s3`, `cherami/vercel-blob` and `cherami/testing` export the same types as in 0.8.0.

### Added

- OpenID Connect sign-in, for a new board with its own empty database and an `https` address. Set `oidc` instead of `host`, with the provider's issuer, a confidential client and the name of the variable that holds its secret. Access is either `"app-linked"` (the provider's signed ID token says who may use the board) or `"standalone"` (you list the approved people), and admins are listed separately. Only people with access can read the board, and `/mcp` is off. An existing board can't move to it: the board refuses a database that already has people or posts in it, or that belongs to another board, provider or environment. It has been tested with a stand-in provider, so try yours before you invite people.
- Private app details. With `appDetails: true`, your app's server calls `createFeedbackDraftLaunch` from `cherami/host` with up to six short labelled values and gets a link that opens a signed-in draft. The person sees the details, can remove any, and has to tick a box to send them. Admins read them from a post's More (⋯) menu for 90 days; they're never in the post itself, the MCP server or webhooks. It needs sign-in through your app, an `https` address and `0007_private_app_details.sql`.
- `cherami check` recognises a board that uses OpenID Connect. It checks the address and the database, and leaves the provider to you: sign in from a browser. `/api/health` answers `board_storage_unavailable` when the database belongs to a different sign-in setup.
- When OpenID Connect sign-in fails because of the provider, the client's settings or the database, the board logs one line with the step (`discovery`, `exchange` or `storage`) and an error code. It never logs a code, token or secret.
- Theme variables `--ca-app-details-viewport-height` and `--ca-draft-checkbox-size`, both only for app details.

### Changed

- To go back to an older version, redeploy it and leave the database migrated. The [upgrade guide](https://landing.cher-ami.workers.dev/docs/guides/upgrade/#go-back-to-an-older-version) and `cherami upgrade --to` used to say to restore the database, which deletes everything posted since the upgrade.
- JSON request bodies, including those sent to `/mcp`, are limited to 64 KB, more than the longest post needs. The limit applies while the body is read, and a longer one gets a 413.
- `verifyWebhook` from `cherami/host` reads at most 256 KB, more than any event the board sends. A longer body throws `WebhookVerificationError` with "Webhook body is too long", so a receiver that follows the guide answers 401.

## [0.8.0] - 2026-12-13

Posts can have comments now, and a post's page lists its changes among them in one timeline. Comments are off unless you turn them on with the new `comments` setting (`"signed-in"`, `"authors"` or `"admins"`); see [Turn on comments](https://landing.cher-ami.workers.dev/docs/guides/comments/). The board can also send signed webhooks about posts, images and comments to your own endpoints, with the new `webhooks` config; see [Send webhooks](https://landing.cher-ami.workers.dev/docs/guides/webhooks/). Install it with `pnpm add github:woostack-labs/cherami#v0.8.0`.

Boards on 0.7.0 keep working with no config change: sign-in, sessions, posts and votes work as before, and with `comments` and `webhooks` unset the board looks and behaves as before (the comment routes and the timeline answer 404, and nothing is sent). Every board does need the new migration, `0006_comments.sql`, before it deploys, whether or not it turns comments on: the new version reads its table and columns on every page, and a board that deploys before migrating answers 500 and `/api/health` reports `database_not_migrated`. If you wrote your own database adapter, or code beyond the config, see "If you wrote your own database adapter" and "Type changes" below.

### Upgrade from 0.7.0

1. Install the new tag in the board. In the board's folder, `pnpm exec cherami upgrade` installs it and names the new migration; by hand, it's `pnpm add github:woostack-labs/cherami#v0.8.0`. Install the same tag in your app's server too if it uses `cherami/host`: `verifyWebhook` is new there, and an app that receives webhooks needs it.
2. Apply the new migration, `0006_comments.sql`, to the deployed database, then deploy. Do it whether or not you turn comments on.

   On Cloudflare Workers (D1), in the board's folder:

   ```sh
   pnpm exec wrangler d1 migrations apply DB --remote
   pnpm exec wrangler deploy
   ```

   (Run the first command with `--local` instead to try it with `wrangler dev`. The `deploy` script `cherami init` writes, `pnpm run deploy`, runs both, in that order. The quick start's `wrangler.jsonc` points `migrations_dir` at the installed package's `dist/migrations`, which now includes `0006_comments.sql`, so Wrangler finds it by itself.)

   On a Node server (libSQL, Turso or Postgres) or on Vercel, run `pnpm exec cherami migrate` (with `DATABASE_URL` set), which applies the package's migrations for that database, `0006_comments.sql` included, and skips any already applied; your deploy already runs it on Vercel, as part of its build command. On a Node server, rebuild with `pnpm exec cherami build` before the new version starts.

   The migration adds the `comments` table and a `comments_locked` column on `posts` (0 for every existing post), and lets the admin record (`moderation_events`) hold comment events: locking and unlocking a post's comments, and hiding and unhiding one comment. On SQLite (D1, libSQL and Turso) that last part copies `moderation_events` into a new table with the new rules, keeping every row and id; on Postgres it changes the table's checks in place.

3. Check the live board: `pnpm exec cherami check <board url>`.

No config change is needed. With `comments` unset (its default is off) and `webhooks` unset, the board looks and works as before: no comments, no timeline on the post page, the comment routes and `GET /api/posts/:id/timeline` answer 404, and nothing is sent. To turn comments on, set `comments` and deploy (no further migration); to send webhooks, set `webhooks` and give each webhook's `secret` variable a `whsec_` secret, as [Send webhooks](https://landing.cher-ami.workers.dev/docs/guides/webhooks/) describes. A board on 0.5.0 or 0.6.0 can come straight to 0.8.0 with the same steps, applying `0006_comments.sql`; read 0.6.0's upgrade notes (its custom CSS changes) and 0.7.0's (`StoredFile.size`) for what changed in between.

#### If you wrote your own database adapter

- **Comments.** `Database.comments` is optional, and an adapter without it keeps working on boards that leave `comments` off. A class-based adapter keeps working there too: with comments off (and with no file storage) the board doesn't copy the adapter, it wraps it in a small object that forwards each call to the original instance, so methods on its prototype, methods only a getter exposes, and methods using native `#private` fields all still run with the instance as their receiver, session lookups included. Read-only adapters (a frozen object, or properties with only a getter) work as well, since the board never writes to the adapter. And what's turned off is absent from the wrapper however the adapter defines it (own property, prototype, or getter): with comments off there is no `comments` for anything, MCP included, to read, and with no storage likewise no `images`. You don't need to expose bound methods as its own properties. To support comments on, add a `comments` (`CommentRecords`) to your adapter: `list`, `events` (a post's recorded changes for its timeline), `postState`, `find`, `add`, `delete` and `setHidden`, as [Write a database adapter](https://landing.cher-ami.workers.dev/docs/guides/database-adapter/) describes. A board with comments on refuses to start with an adapter that has none. The built-in D1, libSQL and Postgres adapters already have it. With it, your `listPosts` and `getPost` also give each post with visible comments its `commentCount`, `getPost` gives a locked post `commentsLocked`, and `moderatePost` takes `commentsLocked`.
- **`databaseContract` needs `deletePost`.** The setup your test passes to `databaseContract` from `cherami/testing` now returns `deletePost` beside `db`: a function that deletes a post straight in your database, as your host would (the board itself never deletes posts), so the suite can check that a post's comments go with it. A setup that returns only `{ db }` no longer type-checks.
- **`images.find` must return `removedBy`** for `image.removed` webhooks, as under "Added" below: who removed the image (`{ hostUserId, displayName }`, or null when it isn't removed). Without it the board sends no `image.removed` events, and the contract suite checks for it, so a custom adapter's contract run fails until its `find` returns it (`LEFT JOIN` the user in `removed_by`, as the built-in adapters do). The built-in adapters fill it in.

#### Labels

- **The resolved `Labels` has 46 new required keys** for comments and the timeline: `commentsCount` (its `{ one, other }` forms are the only plural one among them), `commentsHeading`, `commentsEmpty`, `commentsShowMore`, `commentsLoadError`, `commentLabel`, `commentPlaceholder`, `commentSubmit`, `commentSending`, `commentRequired`, `commentTooLong`, `commentRateLimited`, `commentFailed`, `commentAdded`, `signInToComment`, `commentsSignInBody`, `commentsAuthorsOnly`, `commentsAdminsOnly`, `commentsClosed`, `lockComments`, `unlockComments`, `commentsLockedToast`, `commentsUnlockedToast`, `commentMenuFor`, `hideComment`, `unhideComment`, `commentHiddenToast`, `commentUnhiddenToast`, `deleteCommentAction`, `deleteCommentTitle`, `deleteCommentBody`, `deleteComment`, `deletingComment`, `commentDeletedToast`, `deleteCommentFailed`, `commentHiddenBy`, `timelineStatus`, `timelineCommentsLocked`, `timelineCommentsUnlocked`, `timelineEdited`, `timelineHidden`, `timelineUnhidden`, `timelineCommentHidden`, `timelineCommentUnhidden`, `timelineImageRemoved` and `timelineAdminOnly`. Breaking only for code that builds a whole `Labels` object, such as a test fixture: it has to provide them (or start from `DEFAULT_LABELS`, which has them). A config's `labels` takes any of them, all optional, so configs compile as before.

Type changes, for code beyond the config:

- New and optional, so existing code compiles: `CheramiConfig.comments` (`CommentsSetting`), `CheramiConfig.webhooks` (`WebhookConfig[]`), `PublicConfig.comments`, `BoardConfig.webhooks`, `Database.comments` (`CommentRecords`), `ImageRecord.removedBy`, `PostSummary.commentCount`, `PostDetail.commentsLocked`, `PostDetail.canComment`, `ModerationEvent.comment`, `ModerationChange.commentsLocked` and `BoardInputs.env`, as described above and under "Added".
- `ModerationEvent.kind` can now be `"comments_locked"`, `"comments_unlocked"`, `"comment_hidden"` or `"comment_unhidden"` as well as the five it had. Breaking for an exhaustive `switch` over it.
- New from `cherami`: the `PUBLIC_EVENT_KINDS` and `TIMELINE_EVENTS_MAX` constants, and the `CommentPage`, `CommentPostState`, `CommentRecord`, `CommentRecords`, `CommentsSetting`, `PostComment`, `TimelineEntry`, `TimelineEvent`, `TimelineEventRecord`, `TimelinePage` and `WebhookConfig` types.
- New from `cherami/config`: the `COMMENT_MODES` constant and the `CommentsSetting` and `WebhookConfig` types.
- New from `cherami/host`: `verifyWebhook(request, secret)`, the `WEBHOOK_EVENTS` constant, `WebhookVerificationError`, and the `WebhookPayload`, `WebhookPost`, `WebhookActor`, `WebhookComment` and `WebhookEventType` types. `WebhookPost` has the optional `commentCount` and `commentsLocked`, and `WebhookPayload` has `comment` on comment events.
- Breaking for `cherami/testing` setups, as above: `ContractSubject` now requires `deletePost`.
- Nothing else changed: `cherami/node`, `cherami/vercel`, `cherami/s3`, `cherami/vercel-blob` and the `cherami` CLI export no new types (`serve` and `createFunction` read webhook secrets from `process.env` themselves), and `FileStorage`, `PostQuery` and `AuthAdapter` have no new fields.

### Added

- Comments. Set `comments` to `"signed-in"` (anyone signed in can comment), `"authors"` (the post's author and the admins) or `"admins"` (the admins only); `false`, the default, keeps them off. Everyone who can see a post reads its comments, oldest first, 20 at a time. A comment is plain text, 1 to 2,000 characters, with its line breaks kept, and an admin's has an Admin badge. Each person can post 10 comments in 10 minutes and 100 a day. Authors delete their own comments; a deleted comment is gone for good, and so are its hide and unhide lines in the post's record. Admins lock a post's comments, which stops new ones, and hide a comment, which removes it for everyone else; both show among the comments, with who did it and when. Hiding a post hides its comments, and deleting a post deletes them. List rows show each post's comment count. See [Turn on comments](https://landing.cher-ami.workers.dev/docs/guides/comments/).
- With comments on, a post's page lists its changes among its comments, oldest first, each with who made it: "Rae T. marked this [Planned]", "Rae T. closed comments", "Rae T. reopened comments" and "Rae T. edited the post" for everyone, and for admins also hiding or unhiding a comment or the post and removing an image, marked as admin-only. Admins' record line under the post gives way to this list on the post page; the record item in the list's More (⋯) menu stays. With comments off, the post page is as before.
- `GET /api/posts/:id/timeline` answers a post's comments and changes in one list, `{ entries, nextCursor, count }`, a page of 20 comments with the changes among them, each page ending just before the next one's first comment. With comments off, it answers 404.
- Routes: `GET` and `POST /api/posts/:id/comments`, `DELETE /api/comments/:id` (the comment's author) and `PATCH /api/comments/:id` with `{ hidden }` (admins). `PATCH /api/posts/:id` takes `commentsLocked`. With comments off, the comment routes answer 404. Posts carry `commentCount` once they have visible comments, and `commentsLocked: true` when locked.
- Webhook events `comment.created`, `comment.deleted`, `comment.hidden` and `comment.unhidden`, each with the `comment`: its `id`, `body`, `createdAt`, `hidden` and `author` (`displayName`, `hostUserId` and `admin`). `cherami/host` exports its type, `WebhookComment`. On a board with comments on, every event's `post` also has `commentCount` once it has visible comments and `commentsLocked: true` while they're locked. The `comment.hidden` and `comment.unhidden` type is the change the admin's request made.
- The MCP server's `get_post` returns a post's visible comments, and `list_posts` and `get_post` give each post's `commentCount`.
- `Database` has an optional `comments` (`CommentRecords`, including `events`, a post's recorded changes for its timeline), which the built-in D1, libSQL and Postgres adapters have; a board with comments on refuses to start without it. The `databaseContract` suite checks it, for an adapter that has it. `cherami` exports `PUBLIC_EVENT_KINDS`, `TIMELINE_EVENTS_MAX` and the `CommentRecords`, `CommentRecord`, `CommentPostState`, `TimelineEventRecord`, `PostComment`, `CommentPage`, `TimelineEntry`, `TimelineEvent`, `TimelinePage` and `CommentsSetting` types, and `cherami/config` exports `COMMENT_MODES`.
- Webhooks. List your own endpoints in the new `webhooks` config field, `[{ url, events?, secret }]`, and the board sends each one a signed `POST` when a post is created (`post.created`), edited (`post.edited`), moved to a new status (`post.status_changed`, with `previousStatus`), hidden (`post.hidden`) or unhidden (`post.unhidden`), or when an image's removal from it is final (`image.removed`, sent once the 20-second Undo window has passed and the board deletes the file; a removal that's undone sends nothing). Each event holds the post, the board's name and address, and who made the change (`actor`: `displayName`, `hostUserId` and `admin`). `events` picks which ones a webhook gets; left out, it gets all of them. `secret` names the environment variable (a Worker secret on Cloudflare) that holds the signing secret, never the secret itself. URLs must be `https`, except a `localhost` receiver for a board on `localhost`. See [Send webhooks](https://landing.cher-ami.workers.dev/docs/guides/webhooks/).
- Requests are signed as [Standard Webhooks](https://www.standardwebhooks.com/) define (`webhook-id`, `webhook-timestamp` and `webhook-signature`, HMAC-SHA256), so any Standard Webhooks library verifies them. `cherami/host` exports `verifyWebhook(request, secret)`, which checks a request and returns its event, `WebhookVerificationError`, `WEBHOOK_EVENTS` and the `WebhookPayload`, `WebhookPost`, `WebhookActor` and `WebhookEventType` types. `verifyWebhook` checks the headers before reading the body, signs the body once and compares at most 10 signatures in constant time.
- Delivery runs after the change is saved, in the platform's `waitUntil` on Cloudflare and Vercel and in the same process on Node, so a request never waits on or fails because of a webhook. Each event gets up to 3 attempts with the same `webhook-id`, each with a 10-second timeout; a 2xx answer counts as delivered, and a failed event is logged with its ID.
- A missing webhook secret, or one that isn't `whsec_` and at least 24 bytes in base64, stops a Node server or Vercel Function when it starts, and fails a Worker's requests (500) with the message in its log, naming the webhook. A webhook with a non-`https` URL, unknown `events` or a secret value in place of a variable name stops `cherami build`.
- `ImageRecord`, what a database adapter's `images.find` returns, has an optional `removedBy: { hostUserId, displayName } | null`: who removed the image. The built-in D1, libSQL and Postgres adapters fill it in. A custom adapter compiles and runs as before, but without `removedBy` the board sends no `image.removed` events, and the `databaseContract` suite now checks for it, so a custom adapter's contract run fails until its `find` returns it (`LEFT JOIN` the user in `removed_by`, as the built-in adapters do).
- `BoardInputs` (for `createHandler`) takes an optional `env`, the environment variables the board reads webhook secrets from; `serve` and `createFunction` pass `process.env`. The `WebhookConfig` type is exported from `cherami` and `cherami/config`.

Boards without `webhooks` work exactly as before: nothing is sent and nothing else changes.

## [0.7.0] - 2026-12-10

Boards on a Node server or on Vercel can take image uploads now, as Worker boards on R2 already could. Turn on `images` and pass `storage`: `s3Storage` from the new `cherami/s3` entry keeps the images in any S3-compatible bucket, such as AWS S3, R2, Backblaze B2, Tigris or MinIO, and `vercelBlobStorage` from the new `cherami/vercel-blob` entry keeps them in a private Vercel Blob store. A new guide, [Write a storage adapter](https://landing.cher-ami.workers.dev/docs/guides/storage-adapter/), covers keeping them anywhere else. Install it with `pnpm add github:woostack-labs/cherami#v0.7.0`.

Boards on 0.6.0 keep working with no config change: sign-in with the shared secret, a key pair or in-process `keys` works as before, sessions survive the upgrade, and Worker boards keep their images in R2 exactly as before. This release has no new migration. If you wrote your own storage adapter, or code that reads a stored file's `size`, see "If you wrote your own storage adapter" below: `StoredFile.size` can now be null.

### Upgrade from 0.6.0

1. Install the new tag in the board. In the board's folder, `pnpm exec cherami upgrade` installs it; by hand, it's `pnpm add github:woostack-labs/cherami#v0.7.0`. `cherami/host` hasn't changed in this release, so your app's server can stay on 0.6.0 or move with the board.
2. Deploy. There's no new migration: `dist/migrations` and `dist/migrations-postgres` are the same as in 0.6.0 (and 0.4.0), so `wrangler d1 migrations apply` (or `cherami migrate`) has nothing to do, and running it is safe. On a Node server, rebuild with `pnpm exec cherami build` before the new version starts; on Vercel, the build command does it.
3. Check the live board: `pnpm exec cherami check <board url>`.

No config change is needed. A Worker board with an R2 bucket bound as `IMAGES` keeps its images and its setup. A Node or Vercel board without `storage` works as before; to turn image uploads on there, follow [Turn on image uploads](https://landing.cher-ami.workers.dev/docs/guides/images/). A board on 0.5.0 can come straight to 0.7.0: read 0.6.0's upgrade notes for its custom CSS changes, and there's no migration since 0.4.0.

`aws4fetch` and `@vercel/blob` are optional peer dependencies. Install `aws4fetch` only to use `cherami/s3`, and `@vercel/blob` 2.4 or later only for `cherami/vercel-blob`. A board that uses neither installs neither, and `cherami`, `cherami/node` and `cherami/vercel` import without them.

#### If you wrote your own storage adapter

- **`StoredFile.size` is now `number | null`.** It's what a `FileStorage`'s `get` returns. Null means the storage can't tell the file's size, and the board then serves the image without a `Content-Length` instead of a wrong one. An adapter that returns a number compiles and works as before. Breaking only for code that reads `size` from a `StoredFile`, such as a wrapper around an adapter or a test: it has to handle null.
- A `HEAD` request for an image now cancels the body stream your `get` returned, since the board sends no body. Release whatever the stream holds, such as an open download, when it's cancelled.

Type changes, for code beyond the config:

- `StoredFile.size` is `number | null`, as above.
- New: the optional `storage?: FileStorage | null` in `ServeOptions` (`cherami/node`) and `FunctionOptions` (`cherami/vercel`), so existing code compiles.
- New entries: `cherami/s3` exports `s3Storage` and the `S3StorageOptions` type (`{ endpoint, region, bucket, accessKeyId, secretAccessKey }`), and `cherami/vercel-blob` exports `vercelBlobStorage` and the `VercelBlobStorageOptions` type (`{ token? }`).
- Nothing else changed: `cherami/config`, `cherami/host` and `cherami/testing` are as in 0.6.0, and so is every other type `cherami` exports, `FileStorage`, `Database`, `PostQuery` and `AuthAdapter` included.

### Added

- Image uploads on a Node server and on Vercel. `serve` (`cherami/node`) and `createFunction` (`cherami/vercel`) take a new `storage` option, passed to the board the way `database` is; left out, the board has no file storage, as before. Two adapters ship for it:
  - `s3Storage({ endpoint, region, bucket, accessKeyId, secretAccessKey })` from the new `cherami/s3` entry keeps images in any S3-compatible bucket (AWS S3, R2 through its S3 API, Backblaze B2, Tigris, MinIO and the like), signing requests with `aws4fetch`. It runs on Node, Vercel and Workers.
  - `vercelBlobStorage({ token? })` from the new `cherami/vercel-blob` entry keeps them in a private Vercel Blob store through `@vercel/blob` 2.4 or later, with the project's OIDC token on Vercel and `BLOB_READ_WRITE_TOKEN` elsewhere.

  Both packages are optional peer dependencies: install `aws4fetch` or `@vercel/blob` only for the adapter you use. Both adapters pass `storageContract`, delete in batches of 1,000 and ignore missing keys. Images are still served only by the board, at `/api/images/<id>`, with the same checks and privacy rules as with R2.

- New guide: [Write a storage adapter](https://landing.cher-ami.workers.dev/docs/guides/storage-adapter/). [Turn on image uploads](https://landing.cher-ami.workers.dev/docs/guides/images/) now covers all three hosts.

### Changed

- The error when `images` is on and the board has no file storage names the fix for its platform. A Worker says "cherami: `images` is on, but the board has no file storage. Bind an R2 bucket as IMAGES in wrangler.jsonc, or turn `images` off.", and a Node server, a Vercel Function or `createHandler` says "… Pass `storage`, such as s3Storage from cherami/s3 or vercelBlobStorage from cherami/vercel-blob, or turn `images` off.", in place of "Node and Vercel hosts can't store images yet".
- `StoredFile.size`, what a file storage adapter's `get` returns, is now `number | null`: null when the storage can't tell the file's size, and the board then serves the image without a `Content-Length`. Adapters that return a number compile and work as before; only code that reads `size` from a `StoredFile` has to handle null.

### Fixed

- A `HEAD` request for an image, `/api/images/<id>`, cancels the stored file's body stream instead of leaving it open, so the storage can close its download.

## [0.6.0] - 2026-12-09

People can search the board: a "Search posts" field above the status filter and sort narrows the list as they type, and the search lives in the address, so a link keeps it. The account menu is clearer, with the person's initials, name and how they signed in in one row, and a short Admin badge for admins. And `newPostNote` puts an optional note, with a link, at the top of the New post sheet, such as "Found a bug? Tell Lantern support". Install it with `pnpm add github:woostack-labs/cherami#v0.6.0`.

Boards on 0.5.0 keep working with no config change: sign-in with the shared secret, a key pair or in-process `keys` works as before, and sessions survive the upgrade. Search shows on every board that has posts, with no setting to turn on. This release has no new migration. If your custom CSS styles the account menu's `.ca-role` class, see "If you use custom CSS" below: that class is gone.

### Upgrade from 0.5.0

1. Install the new tag in the board. In the board's folder, `pnpm exec cherami upgrade` installs it; by hand, it's `pnpm add github:woostack-labs/cherami#v0.6.0`. `cherami/host` hasn't changed in this release, so your app's server can stay on 0.5.0 or move with the board.
2. Deploy. There's no new migration: `dist/migrations` and `dist/migrations-postgres` are the same as in 0.5.0 (and 0.4.0), so `wrangler d1 migrations apply` (or `cherami migrate`) has nothing to do, and running it is safe. On a Node server, rebuild with `pnpm exec cherami build` before the new version starts; on Vercel, the build command does it.
3. Check the live board: `pnpm exec cherami check <board url>`.

No config change is needed. A board on 0.4.0 can come straight to 0.6.0: read 0.5.0's upgrade notes for its license change, which still apply, and there's no migration since 0.4.0 either.

#### If you use custom CSS

- **The `.ca-role` class is gone.** It was the "Admin on this board" line under an admin's name in the account menu. That line is now a short Admin badge beside the name, `.ca-admin-badge`, in the menu's new summary row, `data-ca="account-summary"`. A rule on `[data-ca="account-menu"] .ca-role` now matches nothing and is safe to leave, but it no longer styles anything: move it to `[data-ca="account-summary"]` for the row or `.ca-admin-badge` for the badge.
- The account menu's summary is laid out anew: the initials (`.ca-avatar`, as on the header button), then the name over "Signed in with …", then a separator before Sign out. Rules on `[data-ca="account-menu"] p` still match the name and "Signed in with …" text; check that they still look right.
- The search field's row sits inside `data-ca="board-controls"`, above the status filter and sort, and on phones the status and sort menus now sit on the row under it. If your CSS lays out the controls row, check it on a phone and a wider screen.

If your config renames `labels.adminRole`, set `labels.adminBadge` too: `adminRole` is now what screen readers read for the badge, and the badge itself shows `adminBadge` ("Admin" unless you change it).

Type changes, for code beyond the config:

- Breaking only for code that builds a whole `Labels` object, such as a test fixture: it has new required labels, `searchLabel`, `searchPlaceholder`, `clearSearch`, `searchEmptyTitle`, `searchEmptyBody`, `searchCount` (`{ one, other }`), `searchCountMore` and `adminBadge`. A config's `labels` takes any of them, all optional, so configs compile as before, and code that starts from `DEFAULT_LABELS` gets them.
- New: the `NewPostNote` type (`{ text, link?: { label, href } }`), exported from `cherami/config`, and the optional `CheramiConfig.newPostNote` and `PublicConfig.newPostNote`, so existing code compiles.
- Nothing else changed: `cherami/host`, `cherami/node`, `cherami/vercel`, `cherami/testing` and the adapter types (`Database`, `PostQuery`, `AuthAdapter`, `FileStorage`) are as in 0.5.0.

### Added

#### Search

- A "Search posts" field on its own row above the status filter and sort, on phones and wider screens, whenever the board has posts. The list narrows as people type (after a 250 ms pause, or at once on Enter), keeps the chosen sort and status, and pages through the results with Show more. × or Escape clears it. Screen readers hear the number of matches; the status counts don't change while searching.
- The search lives in the URL as `?q=`, so links, reloads and Back keep it, and typing replaces the history entry instead of adding one per keystroke.
- A search with no matches gets its own state, "No ideas match “…” yet", with New post and Clear search.
- `GET /api/posts` takes the search as `q`: a post matches when every word is in its title or details, in any case. At most 200 characters; longer gets 400. It works alongside `sort`, `status`, `cursor` and the admin's `hidden=true`.
- New labels: `searchLabel`, `searchPlaceholder`, `clearSearch`, `searchEmptyTitle`, `searchEmptyBody`, `searchCount` (`.one` and `.other`) and `searchCountMore`. New page parts: `data-ca="search"`, `"search-input"` and `"search-clear"`; the no-results state is `data-ca="empty"` with `data-reason="search"`.

#### A clearer account menu

- Its top is now one summary row: the same initials as the header button, then the name with "Signed in with …" under it, and a line separating it from Sign out. Admins see a short Admin badge beside their name, and screen readers hear the full role ("Admin on this board") once. Long names end in an ellipsis, and the menu stays at most six targets wide (264px by default).
- New label `adminBadge` (default "Admin"); `adminRole` is now what screen readers read for the badge. Custom CSS can restyle the row through the new page part `data-ca="account-summary"` and the badge through `.ca-admin-badge`. The old `.ca-role` class is gone.

#### The New post note

- `newPostNote`, an optional note at the top of the New post sheet, above the Title field, with an optional link after its text: `newPostNote: { text: "Found a bug?", link: { label: "Tell Lantern support", href: "https://lantern.example/support" } }`. It's muted small text with only the link underlined, and the link opens in a new tab. An admin's Edit post sheet doesn't show it, and custom CSS can restyle it through the new page part `data-ca="post-note"`. Boards that don't set it get the same page as before.
- `link.href` must be a full http(s) address: anything else stops `cherami build` and the Worker's start with "cherami: `newPostNote.link.href` must be a full http(s) address, such as https://example.com/issues".

### Fixed

- A search word longer than 48 characters, such as a pasted address, no longer fails on D1 with "LIKE or GLOB pattern too complex". MCP `list_posts` answered with an error for one. The D1 and libSQL adapters now match words with `instr` instead of `LIKE`, with the same results: every word in the title or details, A to Z in any case, and `%` and `_` as plain characters.

### Contributors

These change only how the repository is developed.

- Cher Ami has its own feedback board, `apps/feedback`, at https://feedback.cher-ami.workers.dev: an ordinary host on a release tag, with GitHub sign-in. CI builds it, and `.github/workflows/feedback.yml` deploys it after an approval.
- The landing page, the docs, the README and CONTRIBUTING link to it for ideas and requests; bugs still go to GitHub issues.

## [0.5.0] - 2026-12-09

Cher Ami is now licensed under the GNU AGPL v3 (`AGPL-3.0-only`) instead of MIT, with one additional term under its section 7(b): every page a board serves shows the "Powered by Cher Ami" notice, with its link, and it can be restyled but not hidden, removed or obscured. No setting turns it off. v0.1.0 to v0.4.0 were released under the MIT License and stay under it. The repository also moved to [woostack-labs/cherami](https://github.com/woostack-labs/cherami), so the install line is now `pnpm add github:woostack-labs/cherami#v0.5.0`; the old path redirects.

Boards on 0.4.0 keep working with no config change: the shared secret, a key pair and in-process `keys` sign in as before, and sessions survive the upgrade. This release has no new migration.

### Upgrade from 0.4.0

1. Read the license change below. The notice now shows on every page whatever the config says, and the AGPL's section 13 matters if you've modified Cher Ami's code and people use your version over a network.
2. Install the new tag in the board, and in your app's server too if it uses `cherami/host`. In the board's folder, `pnpm exec cherami upgrade` installs it. The 0.4.0 `cherami upgrade` still installs from the old path, `github:howarewoo/cherami#v0.5.0`, which redirects and works; to record the new path, install by hand instead: `pnpm add github:woostack-labs/cherami#v0.5.0`.
3. Deploy. There's no new migration: `dist/migrations` and `dist/migrations-postgres` are the same as in 0.4.0, so `wrangler d1 migrations apply` (or `cherami migrate`) has nothing to do, and running it is safe. On a Node server, rebuild with `pnpm exec cherami build` before the new version starts; on Vercel, the build command does it.
4. Check the live board: `pnpm exec cherami check <board url>`.

No config change is needed. If your config sets `poweredBy` or `labels.poweredBy`, it still type-checks and the board still starts, but the setting does nothing: the board logs one warning, on the first request it serves after it starts, naming the option and saying it can be removed. Remove it when you can.

Type changes, for code beyond the config:

- Breaking for code that reads `PublicConfig.poweredBy`: it's gone, since the notice always shows.
- Breaking for code that reads the resolved `Labels.poweredBy` as a string: it's now optional and `@deprecated`, and it's left out of the resolved labels and of `DEFAULT_LABELS`.
- `CheramiConfig.poweredBy` and the config's `labels.poweredBy` are `@deprecated` and ignored. They still compile.
- New and optional, so existing code compiles: `BoardConfig.ignored`, the config options the board ignores and warns about.

### Changed

#### License

- The license is `AGPL-3.0-only`, with an additional term under its section 7(b): you must keep the "Powered by Cher Ami" notice, with its link, in the user interface of every page the board (or any work based on it) serves, legible to anyone using the board over a network. You may restyle it to match your design but may not hide, remove or obscure it. The full terms are in LICENSE; the README's License section and the docs' [License](https://landing.cher-ami.workers.dev/docs/reference/license/) page summarise them.
- If you modify Cher Ami and people interact with your modified version over a network, the AGPL's section 13 says your version must prominently offer all of them an opportunity to receive its Corresponding Source, by providing access to it from a network server at no charge. LICENSE has the full conditions.
- These parts stay under the MIT License, as LICENSE lists them: `cherami/host` (`packages/cherami/src/host/`, and `packages/cherami/src/config/location.ts`, which it uses) and, in a release, their build (`dist/lib/host.js`, `dist/lib/host.d.ts` and the chunks they import that are built from those files); every file `cherami init` writes into your folder; and the `theme.css` that `cherami theme` writes. Their source files, and the files `cherami init` and `cherami theme` write from now on, start with `SPDX-License-Identifier: MIT`; Cher Ami's other TypeScript, JavaScript, CSS and Astro source files start with `SPDX-License-Identifier: AGPL-3.0-only`. The copyright line is "Copyright (C) 2026 the Cher Ami authors".
- The `license` field of the package and of the release `package.json` is `AGPL-3.0-only`.
- Outside contributions need a signed contributor license agreement: see CONTRIBUTING.md and CLA.md.

#### The notice

- The footer's "Feedback board by Cher Ami" credit is now a "Powered by Cher Ami" link to the project, with the Cher Ami pigeon mark, on every page: the list, a post, an admin's views and behind the sign-in sheet. Its text is fixed. It's small and muted, a 44px tap target, and styled by the theme contract; custom CSS can restyle it through `data-ca="powered-by"`.

#### Repository

- The repository moved to [woostack-labs/cherami](https://github.com/woostack-labs/cherami). Install lines are now `github:woostack-labs/cherami#<tag>`, `cherami init` prints them, and `cherami upgrade` and `cherami upgrade --check` read tags from there and install from there. The release `package.json` has `repository: github:woostack-labs/cherami`. Old URLs and install lines redirect, so boards that pin the old path keep working.

### Deprecated

- `poweredBy` and `labels.poweredBy` are ignored: no setting hides the notice or changes its text. They still type-check, and the board logs a warning once when a config sets either; remove them.

### Fixed

- A logo with a dark version (`logo.srcDark`) is centred on the board name in the header, instead of sitting about 6–8px above it. The "Feedback" label stays on the name's baseline.
- The account menu's Sign out label is centred in its row, so the space under it is the menu's padding and no more.

### Contributors

These change only how the repository is developed.

- The landing page and docs moved to Cher Ami's own Cloudflare account as the `landing` Worker, at https://landing.cher-ami.workers.dev, still deployed by Workers Builds. The demo board (`apps/app`) is set up there as the `app` Worker, not deployed yet.

## [0.4.0] - 2026-12-08

Sign-in is simpler. The board and your app can share one secret, `CHERAMI_SECRET`, and `signInHandler` from `cherami/host` is your app's whole sign-in route: no key pair to make, no key set to publish and no `host.jwksUrl` to set. With `host.autoSignIn`, people already signed in to your app open the board signed in, with no Sign in tap, and `createLaunchUrl` makes a link that opens the board signed in from a native app. A board can also live on a path of your site, such as `https://lantern.example/feedback`, from one setting, `url`; people can attach up to 4 images to a new post when you turn uploads on; and `cherami check` tests a live board and your app's sign-in route after a deploy.

Boards on 0.3.0 keep working with no config change: key pairs, `origin`, and boards that leave the new settings out behave as before. Every board needs the new migration, `0005_images.sql`, before it deploys.

### Upgrade from 0.3.0

For a board on Cloudflare Workers:

1. Install the new tag in the board, and in your app's server too if it uses `cherami/host`. In the board's folder, `pnpm exec cherami upgrade` installs it and names the new migration; by hand, it's `pnpm add github:howarewoo/cherami#v0.4.0`.
2. Apply the new migration, `0005_images.sql` (the `post_images` table), to the deployed database, then deploy. Do it whether or not you turn images on: the new version reads that table.

   ```sh
   pnpm exec wrangler d1 migrations apply DB --remote
   pnpm exec wrangler deploy
   ```

   The `deploy` script `cherami init` writes (`pnpm run deploy`) runs both, in that order. Run `pnpm exec wrangler d1 migrations apply DB --local` first to try it with `wrangler dev`.

3. Check the live board: `pnpm exec cherami check https://feedback.lantern.example`, in the board's folder so it reads `cherami.config.ts`. It exits with 1 and names the problem when something's wrong.

On a Node server, with libSQL or Postgres, install the tag, then run `pnpm exec cherami build` and `pnpm exec cherami migrate` (with `DATABASE_URL` set) before the new version starts. On Vercel, the build command from the guide (`cherami build --out public && cherami migrate`) does both on the next deploy.

Nothing else is required. A board with `origin`, a key pair (`host.jwksUrl`, or `jwtAuth({ origin, host, keys })` in your own Worker) and no `images` signs in and serves as it did on 0.3.0, and sessions survive the upgrade. The new settings are all optional:

- **The shared secret, in place of a key pair.** A board with both accepts tokens signed with either, each checked only its own way, so the move has no gap: set `CHERAMI_SECRET` on the board (`pnpm exec wrangler secret put CHERAMI_SECRET`) and deploy it; switch your app to `secret` or `signInHandler` and deploy it; then remove `host.jwksUrl` and your key set route. A Worker that passes its own `jwtAuth({ origin, host, keys })` reads no secret by itself: add `secret: env.CHERAMI_SECRET` to that call, and drop the `auth` adapter once the key pair is gone. See "Move from a key pair to the secret" in Connect sign-in.
- **`host.autoSignIn: true`**, automatic sign-in. It's off unless you set it; `cherami init` sets it for new boards. Turn it on only once your sign-in route answers `prompt=none`: `signInHandler` does, and a route of your own checks `isNoPrompt(request)` and calls `handoffRedirect` with `user: null` for someone signed out.
- **Launch links.** Your app's server calls `createLaunchUrl({ boardUrl, secret | key, user, path? })` and your native app opens the link. The board needs nothing new beyond sign-in, with the secret or a key pair; a custom auth adapter without `verifyLaunch` refuses them.
- **`url` in place of `origin`.** `origin` keeps working for a board at the root of its host. `url` takes the same address, or one with a path such as `https://lantern.example/feedback`; at the root of a host the token audience stays the origin, so your app's tokens still work. Set one of them, not both. In `cherami/host`, `boardUrl` is the new name for `boardOrigin`, which still works.
- **Image uploads**, off by default: set `images: true` and bind an R2 bucket as `IMAGES` in `wrangler.jsonc`. A board with `images` on and no bucket refuses to start. Only Worker boards can store images for now.
- **`cherami check`** after every deploy, as above. With the secret (`--secret`, or `CHERAMI_SECRET` from the environment or `.dev.vars`) it also signs a test user in and out.

The board now refuses an `origin` that isn't an `http(s)` origin with no path, user info, query or fragment, where any string used to pass; a working 0.3.0 board's `origin` already is one.

Type changes, for code beyond the config:

- Breaking for code that reads the resolved labels: `Labels.hiddenNoticeBody` is `{ one, other }`, not a string. The config's `labels.hiddenNoticeBody` widened to a string or `{ one?, other? }`, so a string override keeps compiling and working.
- Breaking for code that extends `MintOptions` as an interface: it's now a type taking exactly one of `secret` or `key`, so use an intersection (`&`). `handoffRedirect` takes the new `HandoffRedirectOptions`, whose `user` can be `null`. `checkReturnTo`'s second argument is the board's `url` (for a board at the root of its host, its origin, as before).
- Breaking for code that extends `JwtAuthOptions` as an interface: it's now a type taking exactly one of `url` or `origin`, with an optional `secret`. `jwtAuth({ origin, host, keys })` compiles and works as before.
- Breaking for an exhaustive `switch` over `ModerationEvent.kind` (a post history entry): it can be `"image_removed"`.
- Breaking only for code that builds these objects whole, such as a test fixture: `Labels` has new required labels (the launch banner's and the images'), `BoardConfig` has `url`, and `PublicConfig` has `basePath` and `images`.
- New and optional, so existing code compiles: `Database.images` (`ImageRecords`), `AuthAdapter.verifyLaunch`, `Adapters.storage`, `BoardInputs.secret` and `storage`, `Env.CHERAMI_SECRET` and `IMAGES`, `secret` in `serve`'s and `createFunction`'s options, `PostInput.images`, `PostSummary.imageCount`, `PostDetail.images` and `PublicConfig.signIn.auto`.

### Added

#### Simpler sign-in

- Sign-in with a shared secret. Set `CHERAMI_SECRET` (at least 32 bytes, used as it is, never decoded) on the board and in your app, and the board accepts HS256 handoff tokens signed with it, with no `host.jwksUrl`. On Cloudflare it's a Worker secret (`wrangler secret put CHERAMI_SECRET`, or `.dev.vars` locally); `serve` from `cherami/node` and `createFunction` from `cherami/vercel` read the environment variable, or take `secret`; `createHandler` takes `secret` in its inputs; `jwtAuth` takes `secret`. A board mounted in your app's own Worker reads the same binding with nothing else to wire up. The secret is never read from `cherami.config.ts`, logged or returned by any route, an empty `CHERAMI_SECRET` counts as unset, and a board with a secret under 32 bytes refuses to start (a Worker answers 500 and logs `cherami: CHERAMI_SECRET is {n} bytes; it needs at least 32.`).
- `signInHandler({ boardUrl, secret | key, getUser, signIn })` in `cherami/host`: the whole sign-in route as a `(request) => Promise<Response>` fetch handler for Workers, Node, Vercel and Hono (`c.req.raw`). It answers 400 for a `return_to` that isn't on the board's exact address with a sign-in state, sends someone signed out through your app's `signIn` and back to the same URL, and otherwise redirects (303) back to the board with a fresh token.
- `mintHandoffToken` and `handoffRedirect` take `secret` as an alternative to `key`. `publicJwks` still refuses `oct` keys, so the secret is never published. `checkReturnTo` (and so `handoffRedirect` and `signInHandler`) now also refuses a `return_to` with user info (`https://u:p@board/…`).
- `cherami init` makes a new 32-byte secret in `.dev.vars` (which the `.gitignore` it writes now ignores, in place of `.signing-key.json`), keeps one already there, and prints the commands to set it on the board and in your app, never the secret itself. It no longer asks for `host.jwksUrl` and `host.issuer`; `--jwks-url` (and `--issuer`) still write a key-pair board, with no secret.
- Automatic sign-in, `host.autoSignIn`, off by default and on in `cherami init`'s config. On the first visit in a browser session with no board session, the board's page opens `host.signInUrl` once with `prompt=none` ("don't prompt", as in OpenID Connect), keeping the page's path and query and the tab's sign-in state. Someone signed in to your app comes back with a token and lands signed in on that page; someone signed out comes back with "not signed in" (`#error=login_required`, no token, read only with the tab's state) and sees the board signed out, with Sign in working as before. Until it knows who's there, the page renders nothing rather than the board signed out. It tries once per browser session, noted in a session cookie (`__Host-cherami_auto_sign_in`, or `__Secure-cherami_auto_sign_in` under the board's path) so new tabs and reloads don't try again, and not again after someone signs out on the board. It never runs for `/mcp`, the API, crawlers or visitors without JavaScript (the server never redirects), and skips the round trip when your app's sign-in route doesn't answer within 3 seconds. A token that fails leaves the board quietly signed out.
- `signInHandler` answers "don't prompt" requests: someone signed out goes straight back with "not signed in", and `signIn` isn't called. `handoffRedirect` takes `user: null` for the same answer, `isNoPrompt(request)` says whether the board asked, and `PROMPT_PARAM` and `NOT_SIGNED_IN` name the parameter and the answer. `cherami init`'s key-pair route checks `isNoPrompt`.
- Launch links, for opening the board signed in from a native app (or any app server). `createLaunchUrl({ boardUrl, secret | key, user, path? })` in `cherami/host` returns `<board url><path>#launch=<token>`. The launch token is its own kind, marked `typ: cherami-launch+jwt`: its audience is the board's address, it lives at most 60 seconds, the board accepts it once (its `jti` shares the used-token store), and it carries only `sub` and `name`, with no `nonce`. The board accepts it only at the new `POST /api/session/launch`, refuses it as a sign-in token, and refuses a sign-in token as a launch token, with the shared secret and with a key pair. `path` is board-relative: an absolute URL, `//host`, a backslash, an escaped slash or a `.` or `..` segment opens the board's home. The page takes the token out of the address bar before anything else runs, signs in, and skips automatic sign-in on that load; a used, expired or misdirected link shows the usual "Please sign in again".
- Not tied to the tab that opens it, a launch link signs in whoever opens it within its minute, so after one the board shows "Signed in as {name}. Not you? Sign out" under the header (page part `data-ca="launch-banner"`, labels `launchNotice` and `launchAnnounce`). It's announced once, politely, without moving focus, and stays until × or Escape, or the first page view after the person's first post or vote, remembered per tab. Its **Sign out** ends the session, shows the board signed out with focus on the header's **Sign in**, and has no Undo.
- `AuthAdapter.verifyLaunch(credential, now)`, optional, and `verifyLaunch` in the built-in `jwtAuth`. A custom adapter without it refuses launch links. The `Launch` type is exported from `cherami`.
- New guide: "Open the board from a native app", with an Expo `WebBrowser.openBrowserAsync` example and a plain server route. How sign-in works explains launch links and their trade-off.

#### Board location

- `url` in `cherami.config.ts`: the board's address, its own host (`https://feedback.lantern.example`) or a path on an existing one (`https://lantern.example/feedback`). Everything follows it: pages and the web app's links, the prebuilt UI's files and `/brand/`, the API, `/mcp`, image URLs and the links `/mcp` gives. At a path, the board answers only under it, and `/feedback` redirects (307, keeping the query) to `/feedback/`. The same build serves any address: the prebuilt UI's file URLs are now relative, and the board writes its path into them when it serves the page. The address must be an `http(s)` URL with no query, fragment or user info, and a path of letters, digits, `-`, `_` and `.` (no `.` or `..` segments).
- Sign-in follows the address. The token's audience is the board's `url` with no trailing slash, so a board on its own host keeps its origin as its audience and tokens minted before `url` still work, while two boards on one site never accept each other's tokens. `checkReturnTo`, `handoffRedirect` and `signInHandler` accept only pages on the board's exact address: for a board at `/feedback`, the same origin and `/feedback` or a page under it, by whole segments and case, refusing `/other`, `/feedbackx`, `/Feedback/`, `/feedback/../other` and any path with an escaped slash or backslash.
- At a path, the session cookie is `__Secure-cherami_session` with `Path=/feedback/`, sent only with the board's requests. `__Host-` requires `Path=/`, which would send the board's session with every request to the rest of the site; a board on its own host keeps `__Host-cherami_session` with `Path=/`.
- `boardUrl` in `cherami/host` (`signInHandler`, `handoffRedirect`, `mintHandoffToken`) and `url` in `jwtAuth`, for the board's address. `boardOrigin` and `origin` are their earlier names and still work for a board at the root of its host (only `boardOrigin`'s origin counts, as before). `checkReturnTo`'s second argument is the board's `url`, path included. `BoardConfig` has `url` (the address) and `basePath` beside `origin`, and `board_info` on `/mcp` gives `url` too.
- `cherami init --url <address>` (`--origin` still works, and it now asks for the address as its own host or a path) writes `url` in the config and, for a board on the web, the matching `routes` in `wrangler.jsonc`: a Custom Domain for its own host, or zone routes for the path and everything under it (`lantern.example/feedback` and `lantern.example/feedback/*`, with `zone_name`).
- New guide: "Serve the board on a path", with the zone routes and the trailing-slash redirect on Workers, the proxy on a Node server, and the build and routes on Vercel (`examples/vercel-host/vercel-path.json`). The Quick start shows both addresses, and the configuration reference documents `url`.

#### Image uploads

- Image uploads, off by default. `images: true` in `cherami.config.ts` lets a signed-in person attach up to 4 images (JPEG, PNG, WebP or GIF, 5 MB each) to a new post. The files go in an R2 bucket bound as `IMAGES`; a board with `images` on and no bucket refuses to start (on a Worker, every request answers 500 and the log says ``cherami: `images` is on, but the board has no file storage…``). Node and Vercel hosts can't store images yet. New guide: "Turn on image uploads".
- The New post sheet's **Images** field, when uploads are on: Add images, paste or drop, a strip of square previews with remove, upload progress and Retry, and a message for each refused file (HEIC, another type, over 5 MB or a 5th image). The browser shrinks photos to about 2000 pixels before uploading. Post waits for uploads and won't post while one has failed. The post page shows the images in one row at their own shape, 176 pixels tall on phones and 220 on wider screens, scrolling sideways with an edge fade, and ‹ › with a pointer; selecting one opens an enlarged view (‹ "2 of 4" ›, Escape returns focus). Admins get a More (⋯) menu on each image to open it or remove it, with Undo. List rows show an image icon and the count. All of it works by keyboard and screen reader; images are announced as "Image 2 of 4".
- Labels for all of it (`imagesLabel`, `addImages`, `imagesHint`, `openImage`, `viewerTitle`, `removeImageAction`, `recordImageRemoved`, the plural `imagesAdded` and `imagesCount`, and the rest in the configuration reference), theme variables `--ca-image-radius`, `--ca-image-surface`, `--ca-image-border`, `--ca-image-preview-height`, `--ca-image-preview-height-wide`, `--ca-size-image-preview`, `--ca-image-viewer-surface`, `--ca-progress-fill`, `--ca-progress-track` and `--ca-motion-duration-viewer`, and page parts `data-ca="image-field"`, `image-add`, `image-picks`, `image-pick`, `post-images`, `image-previews`, `post-image`, `image-admin`, `image-viewer`, `viewer-close` and `image-count`.
- `POST /api/images` uploads one image as the raw request body, for signed-in people on the board's own pages: the one route whose body isn't JSON. The board tells the type from the file's bytes (never SVG), refuses more than 5 MB, keeps only the parts each JPEG, PNG, WebP or GIF needs to show (so EXIF, XMP and C2PA, with any GPS position, comments, text and private data all go), and stores the file under a random ID. Uploads are rate limited per person (30 in 10 minutes, 100 a day), and one never attached to a post is deleted after an hour.
- `GET /api/images/<id>` serves an image from the board's own origin with its type, `X-Content-Type-Options: nosniff` and a long private cache. A hidden post's images answer 404 to everyone but admins.
- `POST /api/posts` takes `images`, up to 4 IDs of the author's own uploads, attached all or none. `PostSummary.imageCount` and `PostDetail.images` (`{ id, url, width, height }`) appear on posts that have images, and the MCP's `get_post` gives the images' full URLs.
- Admins remove an image with `DELETE /api/posts/<post>/images/<image>`: it's gone from the post at once, the post's history records `image_removed`, and `PUT` on the same address undoes it for 20 seconds. The file is deleted from the bucket by the clean-up after a write, 30 seconds or more after the removal, so it never races Undo. Turning `images` off later stops new uploads only: existing images keep showing, being served and being removable while the bucket stays bound. Without the bucket, posts show no images until it's back.
- Migration `0005_images.sql`, in `dist/migrations` and `dist/migrations-postgres`: the `post_images` table. Expand-only.
- `FileStorage`, the file storage adapter interface, with `r2Storage(bucket)` built in, `storage` in `createWorker`'s adapters and in `createHandler`'s inputs, and `storageContract` in `cherami/testing`. `Database` gains an optional `images` (`ImageRecords`); the D1, libSQL and Postgres adapters have it and pass the contract suite's new image cases. A custom database adapter without it keeps working on boards that leave images off.

#### cherami check

- `cherami check <board url>`: tests a live board at its own host or a path, reporting each step as pass, fail or skipped with the fix, and exits with 1 on any failure, for a deploy pipeline. Without a secret it only reads: the board answers at its address and its `url` setting matches it, its database is migrated, sign-in is configured, the app's sign-in route sends someone signed out to its sign-in with the return URL kept and answers 400 for a `return_to` off the board, with `host.autoSignIn` on it answers `prompt=none` with `login_required` and no login screen, and with a key pair, `host.jwksUrl` (from the folder's `cherami.config.ts`) has a usable key. With the shared secret (`--secret`, or `CHERAMI_SECRET` from the environment or `.dev.vars`, never printed) it signs a test user, `cherami-check`, in and out with a sign-in token and a launch token, and says whether a refusal is the wrong secret, the wrong audience or clock skew. The test user never posts, votes or moderates, the check fails if it's an admin, and it writes only what any sign-in writes. Each problem it reports has a row in the sign-in guide's troubleshooting, the Quick start ends with it, and the Node and Vercel guides run it after deploying.
- `GET /api/health`: `{ "status": "ok" }`, or 503 with `database_not_migrated` or `database_unavailable` (and `cherami: health check failed` in the log), from a read that needs every migration's tables. It tells nothing else about the board.

### Changed

- `host` without an address now says ``cherami: `host` needs `url`, the board's public address (the token audience)``. `origin` with a path is refused with a pointer to `url`, and a config with both `url` and `origin` is refused. `origin` (and `jwtAuth`'s `origin`) is now checked like `url` when the board starts: an `http(s)` origin with no user info, query or fragment, where any string used to pass.
- `cherami/host`'s address errors name `boardUrl` (or `boardOrigin`) and what's wrong with it, in place of `cherami/host: boardOrigin is not a URL`.
- When both are configured, the board accepts tokens signed with `CHERAMI_SECRET` and with your key pair, each checked only its own way: HS256 only with the secret, and only when it's set, so a key-pair board refuses every HS256 token and a forged header can't switch it to a secret; public-key algorithms only against the key set and `host.algorithms`; `none` never. A board with only the secret refuses ES256 and other public-key tokens.
- With built-in sign-in and neither a secret nor keys, the board's error is now ``cherami: `host.jwksUrl` is missing and CHERAMI_SECRET isn't set…``, and a Node server or Vercel Function refuses to start with it rather than failing each request.
- `MintOptions` in `cherami/host` is now a type that takes either `secret` or `key` (exactly one), with `HandoffRedirectOptions` for `handoffRedirect`. Code that passes options keeps compiling; code that `extends MintOptions` as an interface uses an intersection (`&`) instead.
- `host.issuer` is optional in the docs and `cherami init`. Without it, tokens with any issuer (or none) are accepted, as before.
- The docs lead with the secret and the handler: the Quick start and Connect sign-in use them, the key-pair steps moved to "Use a key pair", and How sign-in works, the troubleshooting tables and the configuration reference (`CHERAMI_SECRET`) cover both.

### Fixed

- The note an admin sees on a hidden post with 1 vote reads "Its 1 vote is kept and counts again once it’s back." in place of "Its 1 vote are kept and count again". `labels.hiddenNoticeBody` now has a form for 1 vote and one for any other count, `{ one, other }` like `labels.imagesCount`; 0 votes uses `other` ("Its 0 votes are kept…"). A plain string still works and is used for every count, so existing overrides keep working unchanged.

### Contributors

These change only how the repository is developed.

- CI runs a Workers smoke test: the demo board built and run in workerd through `wrangler dev`, with no Cloudflare account. The Workers, Node and Vercel smoke tests each run the same board at `https://feedback.example.test` and at `https://example.test/feedback`, changing only `url` and its route, and load it in headless Chrome, which must ask for nothing outside the board.
- The demo host, `examples/node-host` and `examples/vercel-host` sign in with the secret, and their smoke tests sign in end to end through `signInHandler`. The demo host's Lantern stand-in has `/open-feedback`, and the Workers, Node and Vercel smoke tests open a launch link in Chrome at a subdomain and at a path, and open it again to see it refused.
- The Workers, Node and Vercel smoke tests run the real `cherami check` against their board at its own host and at a path: it passes on the correct setup and names an unreachable board, an unmigrated database, a missing sign-in route, a route that accepts a foreign `return_to`, the wrong secret and the wrong audience, and the board's posts and votes are unchanged after it.
- The demo board (`apps/app`, with `examples/demo-host`'s config) has image uploads on, with a local R2 bucket in dev.

## [0.3.0] - 2026-12-07

A board can now run outside Cloudflare: on a plain Node server with a libSQL database (a SQLite file or Turso) or Postgres (Neon, Supabase or any Postgres server), in Docker, on Fly, Railway, Render or any VPS, or on Vercel with Turso or Postgres. Cloudflare Workers with D1 stays the default. `jwtAuth` can take your app's public keys in-process, so an app can serve the board from its own Worker. The board gains a Trending sort, and the new `cherami init` and `cherami upgrade` commands set a board up and move it to a newer release.

### Upgrade from 0.2.0

For a board on Cloudflare Workers:

1. Install the new tag in the board, and in your app's server too if it uses `cherami/host`: `pnpm add github:howarewoo/cherami#v0.3.0`. (`cherami upgrade` arrives in this release, so this one upgrade is by hand.)
2. Apply the new migration, `0004_trending.sql` (an index on votes for Trending), to the deployed database, then deploy:

   ```sh
   pnpm exec wrangler d1 migrations apply DB --remote
   pnpm exec wrangler deploy
   ```

   Run `pnpm exec wrangler d1 migrations apply DB --local` first to try it with `wrangler dev`.

There are no config or Wrangler changes. Two changes reach code beyond the config:

- Breaking for code that reads the resolved config: `ResolvedHost.jwksUrl` is now `string | null` (null when the config leaves `host.jwksUrl` out). `jwtAuth({ origin, host })` with the resolved config compiles and works as before.
- Breaking for custom database adapters: `listPosts` must handle `sort: "trending"` and the new required `now` field (see Trending below). The built-in D1, libSQL and Postgres adapters do.

### Added

#### New hosts and databases

- `cherami/node`: `serve({ config, database })` runs the board on a Node 22 server. It serves the files `cherami build` writes with the same content types and cache headers as Workers static assets, and answers every request as the configured `origin`, so sign-in and cookies work behind a proxy or TLS terminator. `clientIpHeader` names the header a proxy puts the client's address in, for the per-address rate limits. `nodeAssets(directory)` is its static file server on its own.
- `cherami/vercel`: `createFunction({ config, database })` is the board as a Vercel Function on the Node.js runtime, the default export of a file in `api/`. Vercel's CDN serves the files `cherami build` writes, through the routes in the guide's `vercel.json`. The function takes the client's address from Vercel's forwarded header and hands clean-up after each write to `waitUntil` from `@vercel/functions`, which a Vercel host installs.
- `libsqlDatabase(client)`, exported from `cherami`: a database adapter for a `@libsql/client` client, on a local `file:` database or Turso. It runs the same SQL and migrations as the D1 adapter. Install `@libsql/client` beside `cherami` to use it.
- `postgresDatabase(pool)`, exported from `cherami`: a database adapter for Postgres over a `pg` `Pool` (or anything with its `query` and `connect`, such as `@neondatabase/serverless`). It never names a prepared statement, so it works through Neon's pooled URL and Supabase's transaction pooler. Its migrations, the same schema as the SQLite ones, ship in `dist/migrations-postgres`. Install `pg` beside `cherami` to use it.
- `cherami migrate [--database <url>]` applies pending migrations to a libSQL database (`DATABASE_URL` by default, with `DATABASE_AUTH_TOKEN` for Turso) or a Postgres one (a `postgres://` or `postgresql://` URL; a CA certificate can come from `DATABASE_CA_CERT`). Each migration runs in a transaction and is recorded in `cherami_migrations`, so a second run changes nothing; on Postgres it also takes a lock, so two deploys migrating at once take turns. Run it from your deploy or build script: the server never applies migrations.
- `createHandler(config, { database, auth, assets })`, exported from `cherami`: the board as a function from a standard `Request` to a `Response`, with no Cloudflare types, for other platforms. `createWorker` is now the Cloudflare entry built on the same routes, with the same call, `adapters` and `wrangler.jsonc` as before.
- `@libsql/client`, `pg` and `@vercel/functions` are optional peer dependencies, alongside Vitest. Workers hosts install none of them, and the Workers entry never imports them.
- New guides, "Deploy on a Node server" (a Dockerfile, libSQL or Postgres, a custom domain behind a proxy) and "Deploy on Vercel" (the function, `vercel.json`, environment variables, the database, migrations in the build and the custom domain). `examples/node-host` and `examples/vercel-host` are working hosts. The adapter and CLI references cover the new exports and commands.

#### Sign-in

- `jwtAuth({ origin, host, keys })` takes an optional in-process key source: a function returning your app's public key set, such as one built with `publicJwks` from `cherami/host`. With it, the board never fetches `host.jwksUrl`, so an app that serves the board from its own Worker by hostname doesn't fetch its own domain. The keys are cached and reloaded for an unknown `kid`, like fetched keys. `host.jwksUrl` can be left out of the config when an auth adapter supplies the keys; without either, the board fails to serve every request with "cherami: `host.jwksUrl` is missing" until `host.jwksUrl` is set or `keys` are passed. The sign-in guide has a new section, "Mount the board in your own Worker".

#### Trending

- Trending, between Top and New: posts ranked by the votes they received in the last 7 days, then by total votes, then the newer post. `?sort=trending` opens it and survives a reload and Back; `/` still opens on Top. On phones the sort is now a compact menu beside the status menu, and each option says what it means. Desktop keeps the segmented control, now Top / Trending / New.
- `GET /api/posts?sort=trending`, with status filters, the admin's Hidden view and cursors, and `sort: "trending"` in the MCP's `list_posts`. An unknown sort's 400 now says `sort must be top, trending or new`.
- Labels `sortTrending` ("Trending"), `sortTopHint` ("Most votes"), `sortTrendingHint` ("Most votes this week") and `sortNewHint` ("Newest first"), and page parts `data-ca="sort-menu"`, `sort-menu-button`, `sort-menu-list`, `sort-menu-option` and `sort-menu-hint`.
- Migration `0004_trending.sql`: an index on `votes (post_id, created_at)` that keeps counting a post's recent votes cheap.
- For custom database adapters: `PostQuery.sort` can be `"trending"`, and `PostQuery.now` (required) is the time the 7-day window (`TRENDING_WINDOW`, exported from `cherami`) counts back from. A trending cursor must pin that window, so later pages count the same votes. The contract suite in `cherami/testing` checks all of it.

#### The cherami command

- `cherami init` writes a new Workers board's files into the current folder: `src/worker.ts`, `wrangler.jsonc`, `.gitignore`, `cherami.config.ts`, a starter `theme.css` and `logo.svg`, and `dev` and `deploy` scripts that apply the D1 migrations before `wrangler dev` and `wrangler deploy`. It asks its questions or takes every answer as a flag (`--origin`, `--name`, `--app-url`, `--sign-in`/`--no-sign-in`, `--jwks-url`, `--issuer`, `--sign-in-url`, `--admin`, `--yes`), never overwrites a file without `--force`, and prints the `cherami/host` code your app's server needs. The Quick start now uses it.
- `cherami upgrade` moves a board to the newest release tag, or `--to vX.Y.Z`: it finds the tags with `git ls-remote` (no token), installs with the folder's package manager (pnpm, npm, Yarn or Bun) and prints the changelog sections in between, then lists their incompatible changes and new migrations. `--check` only reports, exiting 0 when current and 2 when a newer release exists. It never applies migrations or deploys.

### Changed

- The board drops NUL characters (U+0000) from post titles and details, admins' edits, search words and display names, and refuses a sign-in whose user ID or token ID has one. Postgres can't store NUL, so every database adapter stores and finds the same text.
- Background clean-up after a write (expired sessions, sign-in tokens and rate-limit counters) also runs on platforms without `waitUntil`, unawaited; a failure is logged as `cherami: pruning expired rows failed` and never fails the response.
- The board's page is branded with plain string edits of the prebuilt `index.html` instead of Workers' `HTMLRewriter`, so every platform serves the same page. On Workers the page is unchanged.

### Fixed

- The header's brand label (such as "Feedback") now sits on the same text baseline as the product name, with any brand font or size.

### Contributors

These change only how the repository is developed.

- CI runs on GitHub-hosted runners for every pull request and push to main, and is the merge gate: `pnpm check`, the landing build, `pnpm build:package` and the `dist/` manifest check, plus a Postgres 17 service for the Postgres tests and smoke tests of `examples/node-host` (libSQL and Postgres) and `examples/vercel-host` (`vercel build`, no account). The release workflow runs on a GitHub-hosted runner and creates the GitHub release only when `pnpm release` hasn't.
- The `dist/` manifest check requires every entry point and refuses a Workers entry that imports Node-only code (`node:`, `@libsql/client`, `pg`, `@vercel/functions`). A test fails when a SQLite migration has no Postgres migration with the same number.
- The landing page and docs deploy as the `cherami` Worker; the build fails in Workers Builds when `SITE_ORIGIN` is missing. The docs header's "Docs" label sits on the Cher Ami name's baseline.

## [0.2.0] - 2026-12-07

Boards now serve a read-only MCP server at `/mcp`, so agents can read posts, statuses and votes.

To upgrade, install `github:howarewoo/cherami#v0.2.0` in the board and in your app's server if it uses `cherami/host`, then deploy. There are no new migrations and no config or Wrangler changes: `/mcp` is on as soon as you deploy, so set `mcp: false` first if you don't want it. A custom database adapter needs to support `query` (below).

### Added

- A read-only MCP server at `/mcp` on every board, so agents (Claude, Codex and other MCP clients) can read it with no keys or sign-in: `list_posts` (Top or New, a status, a word search and paging), `get_post` and `board_info`. It shows only what a signed-out visitor sees: never hidden posts, voters or admin data. Each IP address can make 60 requests a minute. See the docs' "Connect an agent".
- `mcp` in `cherami.config.ts`: `false` turns `/mcp` off (it answers 404). On by default.
- `query` in the database adapter's `listPosts`: a case-insensitive word search over titles and details, at most 200 characters. The contract suite in `cherami/testing` checks it, so a custom database adapter needs to support it.

### Contributors

These change only how the repository is developed. What hosts install is unchanged.

- The landing page and docs moved from `apps/site` to `apps/landing` (`cherami-landing`), and the board's dev server, local D1 database, seed and preview moved from `packages/cherami` to `apps/app` (`cherami-app`). `packages/cherami` is now the library only.
- One root `pnpm dev` (Turborepo) starts the board (http://localhost:5173), the stand-in host (http://localhost:5174) and the landing page and docs (http://localhost:4321), and creates and seeds the local database on the first run. `pnpm dev:host` is gone. The local database is now in `apps/app/.wrangler/`; move `packages/cherami/.wrangler/` there to keep existing local data.

## [0.1.0] - 2026-12-07

The first release.

### Added

- The public board: Top and New, a status filter that doubles as the roadmap, and a page for each post.
- Sign-in through the host app with a short-lived signed token, then posting and voting.
- Admin moderation from the board itself: set a post's status, hide it (with Undo) and unhide it, edit its title and details, a Hidden filter, and a change record of each admin change that only admins see.
- `createWorker`, the board Worker factory: it takes the host's `cherami.config.ts` and serves the prebuilt UI.
- D1 migrations that hosts apply with Wrangler, from `node_modules/cherami/dist/migrations`.
- The database and auth adapter interfaces, the built-in D1 and signed-token adapters, and the database adapter contract suite (`cherami/testing`).
- `cherami/host`, for the host's server: checks the board's return URL, mints the handoff token and serves the JWKS. Works in Workers and Node. It publishes only the public members of RSA, EC and OKP keys.
- The `cherami` command: `cherami build` assembles the UI and brand files for Wrangler, and `cherami theme` turns W3C Design Tokens into `theme.css`.
- The theme contract (`--ca-*` custom properties), including motion durations per part and the sort control's shape, and the brand config, including `files` for a host's fonts.
