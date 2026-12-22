# Cher Ami's site

The landing page (`/`) and docs (`/docs/`) at https://landing.cher-ami.workers.dev: one Astro site, prerendered and served by the `landing` Worker. The docs are in `content/docs`.

## Run it

From the repository root:

```sh
pnpm --filter cherami-landing dev       # http://localhost:4321
pnpm --filter cherami-landing preview   # the built Worker, http://site.localhost:8787
pnpm --filter cherami-landing test
```

The Worker answers only its own host, so open the preview at `site.localhost`, not `localhost`.

The site is styled with the package's default theme, through `--ca-*` variables only. The theme variables and labels references are generated from the package's source. The site isn't indexed; `INDEXABLE` in `src/lib/site.ts` turns that on.

## Deploy

Cloudflare Workers Builds deploys the `landing` Worker on every push to `main` that touches its watch paths. There's no deploy workflow or token in GitHub. Its settings, under **Workers & Pages** > `landing` > **Settings** > **Build**:

| Setting                      | Value                                                                                    |
| ---------------------------- | ---------------------------------------------------------------------------------------- |
| Git repository               | `woostack-labs/cherami`                                                                  |
| Production branch            | `main`                                                                                   |
| Root directory               | `/`                                                                                      |
| Build command                | `pnpm --filter cherami-landing build`                                                    |
| Deploy command               | `pnpm --filter cherami-landing exec wrangler deploy --config dist/worker/wrangler.jsonc` |
| Non-production branch builds | Off: a preview gets its own host, which the Worker rejects                               |
| Build variable               | `SITE_ORIGIN` = `https://landing.cher-ami.workers.dev`, with no trailing slash           |
| Build watch paths            | `apps/landing/*`, `packages/cherami/*`, `pnpm-lock.yaml`                                 |

`SITE_ORIGIN` must be the address people open, or every request answers 404. It's a build variable, not a runtime one: the build writes it into the generated Wrangler config. To move the site to another domain, change it and attach the domain to the Worker.

To try the same build without deploying:

```sh
WORKERS_CI=1 SITE_ORIGIN=https://landing.cher-ami.workers.dev pnpm --filter cherami-landing build
pnpm --filter cherami-landing exec wrangler deploy --config dist/worker/wrangler.jsonc --dry-run
```

## The demo board

`apps/app` is meant for an `app` Worker, which isn't deployed. It still needs a D1 database `cherami` (its ID goes in `apps/app/wrangler.jsonc`), an R2 bucket `cherami-images`, a public sign-in host in place of `examples/demo-host`, and the same `CHERAMI_SECRET` on both. Its build is `pnpm --filter cherami-app build`, with `BOARD_URL` and `LANTERN_URL` set to the two addresses. Its deploy applies the migrations first:

```sh
pnpm --filter cherami-app exec wrangler d1 migrations apply DB --remote --config dist/app/wrangler.json
pnpm --filter cherami-app exec wrangler deploy --config dist/app/wrangler.json
```
