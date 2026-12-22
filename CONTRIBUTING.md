# Contributing to Cher Ami

Ideas and requests go to [the feedback board](https://feedback.cher-ami.workers.dev), and bugs to [GitHub issues](https://github.com/woostack-labs/cherami/issues). This page covers code and docs changes.

## Sign the CLA

Outside contributions need a signed [contributor license agreement](CLA.md). It lets the project offer Cher Ami under other licenses later, while you keep the copyright in what you wrote. A check on your first pull request asks you to sign by posting a comment. Your signature covers later contributions too.

## Develop

You need Node 22.18 or later and pnpm 10.

```sh
pnpm install && pnpm dev
```

This starts the board on http://localhost:5173, a stand-in host app to sign in with on http://localhost:5174, and the docs site on http://localhost:4321. The board uses a local database with sample posts; `pnpm --filter cherami-app db:seed` resets it.

The library is in `packages/cherami`. `apps/app` runs it from source with the config in `examples/demo-host`. [`apps/landing`](apps/landing/README.md) is the site and docs, and [`apps/feedback`](apps/feedback/README.md) is Cher Ami's own board, on a release tag.

## Check

`pnpm check` runs lint, formatting, types and tests; run it before you push. The Postgres tests are skipped unless `CHERAMI_TEST_POSTGRES_URL` points at a throwaway server.

CI also runs each example host's smoke test, which needs Chrome:

```sh
pnpm --filter cherami-demo-host smoke     # Workers
pnpm build:package                        # needed by the next two
pnpm --filter cherami-node-host smoke     # Node
pnpm --filter cherami-vercel-host smoke   # Vercel; needs Docker
```

Set `DATABASE_URL` to an empty Postgres database to run the last two on Postgres.

## Make a change

- Keep a pull request to one change, with the tests that prove it. Title it as a [Conventional Commit](https://www.conventionalcommits.org/), such as `fix(board): keep the filter after a vote`.
- Note user-facing changes under `[Unreleased]` in [CHANGELOG.md](CHANGELOG.md), and document them in `apps/landing/content/docs`.
- Component CSS uses only the `--ca-*` properties in `packages/cherami/src/theme/contract.css`. The docs' list of them is generated from its comments.
- A schema change needs a migration with the same number for SQLite (`src/worker/d1/migrations`) and Postgres (`src/worker/postgres/migrations`).
- Keep source and test files under 600 lines. Longer ones are on a list in `.oxlintrc.json`, which only shrinks.
- Start each new source file with its SPDX header:

  ```ts
  // SPDX-License-Identifier: AGPL-3.0-only
  // See LICENSE for the additional term under section 7(b).
  ```

  Files that run in a host's own app are MIT instead (`// SPDX-License-Identifier: MIT`). [LICENSE](LICENSE) lists them.

- Keep the "Powered by Cher Ami" notice on every page. The license requires it.

Maintainers: [Cutting a release](apps/landing/content/docs/reference/releases.mdx#cutting-a-release) has the steps.
