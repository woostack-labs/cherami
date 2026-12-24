// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
// The Vercel host's smoke test, on the staged package (pnpm build:package, then pnpm stage; needs
// Docker for the Turso stand-in):
//   pnpm --filter cherami-vercel-host smoke
//   DATABASE_URL=postgres://… pnpm --filter cherami-vercel-host smoke   (an empty Postgres database)
// For each location in ../demo-host/location-checks.ts, which has the board's checks, it runs `vercel
// build` with no Vercel account (vercel.json at the board's own host, vercel-path.json at a path) and
// serves the output locally (serve-output.ts). What those routes answer for the static files must
// match Workers static assets (Miniflare). Turso is stood in for by libSQL's own server, sqld.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { signInHandler } from "cherami/host";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { check, checkBoard, LOCATIONS, run, stop, untilUp } from "../demo-host/location-checks.ts";

// libSQL's server, sqld 0.24.33, pinned by digest.
const SQLD =
  "ghcr.io/tursodatabase/libsql-server@sha256:6dd3eb276d9d3604e4a48ac4a999a2e267814732d57d7e94c04ba71482333a67";
const PORT = process.env.CHERAMI_SMOKE_PORT ?? "8792";
const server = `http://localhost:${PORT}`;
const here = new URL(".", import.meta.url).pathname;
const secret = readFileSync(join(here, ".keys/secret"), "utf8").trim();

/** Serves the build with serve-output.ts while `use` runs, which gets a function returning its output. */
async function served(env: NodeJS.ProcessEnv, use: (log: () => string) => Promise<void>) {
  const child = spawn(process.execPath, ["serve-output.ts", PORT], { cwd: here, env });
  let log = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding("utf8").on("data", (chunk: string) => {
      process.stdout.write(chunk);
      log += chunk;
    });
  }
  try {
    await untilUp(server, child);
    await use(() => log);
  } finally {
    await stop(child);
  }
}

/** Compares what the routes answer with Workers static assets on the same files, set up as a board's are. */
async function checkStaticFiles(basePath: string) {
  const directory = join(here, "public", basePath);
  const miniflare = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: "export default { fetch: (request, env) => env.ASSETS.fetch(request) };",
      compatibilityDate: "2026-12-01",
      assets: { directory, binding: "ASSETS", assetConfig: { not_found_handling: "single-page-application" } },
    }),
  );
  const files = readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `/${relative(directory, join(entry.parentPath, entry.name))}`)
    .filter((path) => /^\/(assets|brand)\//.test(path));
  check(
    files.some((path) => /^\/assets\/index-[\w-]+\.js$/.test(path)),
    `the build has hashed UI files under ${basePath}/`,
  );
  try {
    await miniflare.ready;
    // The board itself answers the last ones: its pages and redirects. Its page is branded, so only
    // the files' bodies and cache headers are the same.
    const pages = ["/posts/12", "/index.html", "/index", "/brand", "/assets/missing.js", "/brand/missing.png"];
    for (const path of [...files, ...pages]) {
      const seen = async (response: Pick<Response, "status" | "headers" | "text">, base: string) => {
        const location = response.headers.get("location");
        const body = await response.text();
        return JSON.stringify([
          response.status,
          response.headers.get("content-type"),
          location && `${base}${location}`,
          ...(pages.includes(path) ? [] : [response.headers.get("cache-control"), body]),
        ]);
      };
      // Each body is read as soon as its response arrives: garbage collection can cancel one that a
      // dispatchFetch response still holds unread.
      const [vercel, workers] = await Promise.all([
        fetch(`${server}${basePath}${path}`, { redirect: "manual" }).then((response) => seen(response, "")),
        miniflare
          .dispatchFetch(`http://localhost${path}`, { redirect: "manual" })
          .then((response) => seen(response as unknown as Response, basePath)),
      ]);
      check(vercel === workers, `${basePath}${path} as on Workers`);
    }
    const fallback = await fetch(`${server}${basePath}/assets/missing.js`);
    check(fallback.headers.get("cache-control") === "no-cache", "the routes keep the function's own cache header");
  } finally {
    await miniflare.dispose();
  }
}

let database = process.env.DATABASE_URL;
let container: string | undefined;
const cliConfig = mkdtempSync(join(tmpdir(), "cherami-vercel-cli-"));
try {
  if (!database) {
    const docker = (...args: string[]) => execFileSync("docker", args, { encoding: "utf8" }).trim();
    container = docker("run", "--detach", "--rm", "--publish", "127.0.0.1::8080", SQLD);
    database = `http://${docker("port", container, "8080/tcp")}`;
    await untilUp(`${database}/health`);
  }
  // No Vercel account: a local project stub, an empty CLI config, and no token.
  mkdirSync(join(here, ".vercel"), { recursive: true });
  const project = { projectId: "smoke", orgId: "smoke", settings: { framework: null } };
  writeFileSync(join(here, ".vercel/project.json"), JSON.stringify(project));

  for (const boardUrl of LOCATIONS) {
    const basePath = new URL(boardUrl).pathname.replace(/\/$/, "");
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      DATABASE_URL: database,
      BOARD_URL: boardUrl,
      AUTO_SIGN_IN: "on",
      CHERAMI_SECRET: secret,
      VERCEL_TELEMETRY_DISABLED: "1",
    };
    for (const name of ["VERCEL_TOKEN", "VERCEL_ORG_ID", "VERCEL_PROJECT_ID"]) delete env[name];
    rmSync(join(here, "public"), { recursive: true, force: true });
    const routes = join(here, basePath ? "vercel-path.json" : "vercel.json");
    const flags = ["--standalone", "--global-config", cliConfig, "--local-config", routes];
    const built = run("pnpm", ["exec", "vercel", "build", ...flags], here, env);
    check(
      (basePath ? /no migrations to apply/ : /applied 0001_initial\.sql/).test(built),
      "vercel build builds the board and migrates the database",
    );
    // Brand files of every type the routes name, in the build output and in public/ for Miniflare.
    for (const type of "png jpg jpeg gif webp avif ico woff woff2 ttf otf txt xml webmanifest map mjs".split(" ")) {
      for (const dir of ["public", ".vercel/output/static"])
        writeFileSync(join(here, dir, basePath, `brand/fixture.${type}`), type);
    }
    await served(env, async () => {
      await checkStaticFiles(basePath);
      await checkBoard({ server, boardUrl, lanternOrigin: "https://lantern.example", secret, signInHandler });
    });

    if (process.env.DATABASE_URL && !basePath) {
      // With a CA set, api/board.ts's pool asks this (TLS-less) server for TLS, and it refuses.
      const ca = "-----BEGIN CERTIFICATE-----\n-----END CERTIFICATE-----\n";
      await served({ ...env, DATABASE_CA_CERT: ca }, async (log) => {
        const refused = await fetch(`${server}/api/posts`);
        check(refused.status === 500 && /does not support SSL/.test(log()), "DATABASE_CA_CERT reaches the pool");
      });
    }
  }
  console.log("smoke: the Vercel host works, at its own host and at a path");
} finally {
  if (container) spawnSync("docker", ["rm", "--force", container], { stdio: "ignore" });
  rmSync(cliConfig, { recursive: true, force: true });
}
