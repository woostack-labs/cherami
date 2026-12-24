// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { createClient } from "@libsql/client";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll } from "vitest";
import { libsqlTarget, migrate, postgresTarget } from "../../src/cli/migrate";
import { libsqlDatabase } from "../../src/worker/libsql";
import { createDatabase } from "./postgres";

/** Undoes what the functions below made, once the test file is done. */
const undo: (() => unknown)[] = [];
afterAll(async () => {
  for (const run of undo) await run();
});

/** A new libSQL database in memory, with no tables. */
export function emptyLibsql() {
  const client = createClient({ url: ":memory:" });
  undo.push(() => client.close());
  return { client, db: libsqlDatabase(client) };
}

/** A new libSQL database in memory, with the board's tables. */
export async function migratedLibsql() {
  const opened = emptyLibsql();
  await migrate(libsqlTarget(opened.client), "src/worker/d1/migrations");
  return opened;
}

/** A pool on a new Postgres database, with the board's tables. */
export async function migratedPostgres() {
  const { url, drop } = await createDatabase();
  const client = new Client({ connectionString: url });
  await client.connect();
  await migrate(postgresTarget(client), "src/worker/postgres/migrations");
  await client.end();
  const pool = new Pool({ connectionString: url });
  undo.push(() => pool.end(), drop);
  return pool;
}

/** A stand-in for the prebuilt UI's folder. */
export function clientFolder() {
  const dir = mkdtempSync(join(tmpdir(), "cherami-client-"));
  undo.push(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "assets"));
  writeFileSync(
    join(dir, "index.html"),
    "<!doctype html>\n<html>\n  <head>\n    <title>Feedback</title>\n  </head>\n</html>\n",
  );
  writeFileSync(join(dir, "assets/index-abc.js"), "console.log(1)");
  return dir;
}
