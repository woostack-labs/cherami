// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
// The Node host's smoke test, on the built package (pnpm build:package first):
//   pnpm --filter cherami-node-host smoke
//   DATABASE_URL=postgres://… pnpm --filter cherami-node-host smoke   (an empty Postgres database)
// It builds the board's files, migrates a new libSQL file or that Postgres database, and runs
// server.ts at each location in ../demo-host/location-checks.ts, which has the checks.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { signInHandler } from "cherami/host";
import { check, checkBoard, LOCATIONS, run, untilUp } from "../demo-host/location-checks.ts";

const PORT = process.env.CHERAMI_SMOKE_PORT ?? "8790";
const server = `http://localhost:${PORT}`;
const lanternOrigin = "https://lantern.example.test";
const secret = randomBytes(32).toString("base64url");
const here = new URL(".", import.meta.url).pathname;
const tmp = mkdtempSync(join(tmpdir(), "cherami-node-host-"));
const env = {
  ...process.env,
  DATABASE_URL: process.env.DATABASE_URL || `file:${join(tmp, "board.db")}`,
  PORT,
  LANTERN_URL: lanternOrigin,
  AUTO_SIGN_IN: "on",
  CHERAMI_SECRET: secret,
};

try {
  run("pnpm", ["build"], here, env);
  check(
    /applied 0001_initial\.sql/.test(run("pnpm", ["migrate"], here, env)),
    "cherami migrate applies the migrations",
  );
  for (const boardUrl of LOCATIONS) {
    const board = spawn(process.execPath, ["--import", "./use-dist.mjs", "server.ts"], {
      cwd: here,
      env: { ...env, BOARD_URL: boardUrl },
      stdio: "inherit",
    });
    try {
      await untilUp(server);
      await checkBoard({ server, boardUrl, lanternOrigin, secret, signInHandler });
    } finally {
      board.kill("SIGTERM");
      await once(board, "exit");
    }
  }
  console.log("smoke: the Node host works, at its own host and at a path");
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
