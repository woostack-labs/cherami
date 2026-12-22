// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
// The Workers smoke test: the demo board (apps/app, this folder's config) built with Vite and run in
// workerd by `wrangler dev`, with a local D1 database and R2 bucket. No Cloudflare account or login:
//   pnpm --filter cherami-demo-host smoke
// It runs the board at each location in location-checks.ts, which has the checks. `wrangler dev`
// answers every path on one port, so requests arrive at the board's full path, as a route sends them.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { signInHandler } from "cherami/host";
import { check, checkBoard, LOCATIONS, run, untilUp } from "./location-checks.ts";

const PORT = 8795;
const server = `http://127.0.0.1:${PORT}`;
const lanternOrigin = "https://lantern.example.test";
const secret = randomBytes(32).toString("base64url");
const app = new URL("../../apps/app/", import.meta.url).pathname;

for (const boardUrl of LOCATIONS) {
  const env = { ...process.env, BOARD_URL: boardUrl, LANTERN_URL: lanternOrigin, WRANGLER_SEND_METRICS: "false" };
  run("pnpm", ["exec", "vite", "build"], app, env);
  const persist = mkdtempSync(join(tmpdir(), "cherami-workers-smoke-"));
  const local = ["--config", "dist/app/wrangler.json", "--persist-to", persist];
  const migrated = run("pnpm", ["exec", "wrangler", "d1", "migrations", "apply", "DB", "--local", ...local], app, env);
  check(/0001_initial\.sql/.test(migrated), "the migrations apply to a new local D1 database");
  // In its own process group, so it stops with its workerd.
  const wrangler = spawn(
    "pnpm",
    [
      "exec",
      "wrangler",
      "dev",
      ...local,
      "--ip",
      "127.0.0.1",
      "--port",
      `${PORT}`,
      "--var",
      `CHERAMI_SECRET:${secret}`,
    ],
    { cwd: app, env, stdio: "inherit", detached: true },
  );
  try {
    await untilUp(server);
    await checkBoard({ server, boardUrl, lanternOrigin, secret, signInHandler });
  } finally {
    process.kill(-wrangler.pid!, "SIGTERM");
    await once(wrangler, "exit");
    rmSync(persist, { recursive: true, force: true });
  }
}
console.log("smoke: the Workers host works, at its own host and at a path");
