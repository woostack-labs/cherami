# Cher Ami

A self-hosted feedback board for your app. Anyone can read it, and people post suggestions and vote with your app's own sign-in: the board has no accounts of its own. Admins set statuses, edit and hide posts from the board itself, and a theme file gives it your design. It can also take images and comments, send webhooks and serve a read-only MCP server.

It runs as a Cloudflare Worker with D1, on a Node server with SQLite, Turso or Postgres, or on Vercel with Turso or Postgres.

- [Documentation](https://landing.cher-ami.workers.dev/docs/)
- [Feedback board](https://feedback.cher-ami.workers.dev) for ideas and requests, itself a Cher Ami board
- [GitHub issues](https://github.com/woostack-labs/cherami/issues) for bugs

## Try it

You need Node 22.18 or later and pnpm 10. Releases are git tags; there's no npm package. This runs a read-only board on your computer:

```sh
mkdir feedback && cd feedback
pnpm init && pnpm pkg set type=module
pnpm add github:woostack-labs/cherami#v0.11.0
pnpm add -D wrangler
pnpm exec cherami init --name Lantern --app-url http://localhost:8788 --no-sign-in --yes
pnpm dev   # http://localhost:8787
```

The [quick start](https://landing.cher-ami.workers.dev/docs/quick-start/) adds sign-in. There are guides for [Cloudflare](https://landing.cher-ami.workers.dev/docs/guides/cloudflare/), [Node](https://landing.cher-ami.workers.dev/docs/guides/node/), [Vercel](https://landing.cher-ami.workers.dev/docs/guides/vercel/) and [upgrading](https://landing.cher-ami.workers.dev/docs/guides/upgrade/), and [`examples/`](https://github.com/woostack-labs/cherami/tree/main/examples) has a working host for each platform.

## Contribute

See [CONTRIBUTING.md](https://github.com/woostack-labs/cherami/blob/main/CONTRIBUTING.md). Changes are in [CHANGELOG.md](CHANGELOG.md).

## License

AGPL-3.0-only, with one additional term: every page a board serves keeps the "Powered by Cher Ami" notice, with its link. The code your own app uses, `cherami/host` and the files `cherami init` writes, is MIT. [LICENSE](LICENSE) has the full terms, and the [license page](https://landing.cher-ami.workers.dev/docs/reference/license/) explains them.
