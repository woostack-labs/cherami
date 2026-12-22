# Cher Ami's feedback board

The board at https://feedback.cher-ami.workers.dev. It's an ordinary host on a release tag of the library, not the workspace's `packages/cherami`. People sign in with GitHub through `/auth/github` in the board's own Worker (`src/github.ts`). Admins are listed in `cherami.config.ts` by numeric GitHub ID, because logins can be renamed.

## Run it

From the repository root:

```sh
echo "CHERAMI_SECRET=$(openssl rand -base64 32)" > apps/feedback/.dev.vars   # once
pnpm --filter cherami-feedback dev          # http://localhost:8787
pnpm --filter cherami-feedback test         # the sign-in route, with GitHub stubbed
pnpm --filter cherami-feedback build:check  # a deploy dry run, no login needed
```

Locally, sign-in goes to a stand-in for GitHub (`dev/worker.ts`), where you pick who to be or make it fail.

## Deploy

`.github/workflows/feedback.yml` deploys on a push to `main` that changes this folder or the workflow, or by hand. It checks that the `cherami` pin is a release tag, waits for a reviewer to approve the `feedback` environment, applies the migrations, deploys, and runs `cherami check` on the live board. To approve: **Actions** > **Feedback board** > the run > **Review deployments**.

After each release, move the board to it:

```sh
cd apps/feedback && pnpm exec cherami upgrade   # prints the changelog since the last pin
```

Adjust `cherami.config.ts` if the changelog says so, run `typecheck`, `test` and `build:check`, and open a pull request titled `chore(feedback): upgrade the board to vX.Y.Z`.

To roll back, pick the previous version in Cloudflare under **Workers & Pages** > `feedback` > **Deployments**, then revert the bump on `main`. Migrations only go forward, so first check that the older version runs on the newer schema; if it can't, fix forward.

## Set up again

The Worker, its D1 database and the account are in `wrangler.jsonc`. Outside the repository, the board needs:

1. A GitHub OAuth app under woostack-labs, with the callback `https://feedback.cher-ami.workers.dev/auth/github/callback` and device flow off.
2. Three secrets on the `feedback` Worker, each set with `pnpm --filter cherami-feedback exec wrangler secret put <NAME>`: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and `CHERAMI_SECRET` (from `openssl rand -base64 32`).
3. A Cloudflare API token from the **Edit Cloudflare Workers** template, limited to this account, with **D1: Edit** added. It's the `CLOUDFLARE_API_TOKEN` secret in the `feedback` GitHub environment, which allows only `main` and requires a reviewer.

The board is on Workers Free, which allows 10 ms of CPU a request. If it answers with error 1102, move the account to Workers Paid.
