// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { createClient, type Client } from "@libsql/client";
import { libsqlDatabase as previousDatabase } from "cherami-previous";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, expect, it } from "vitest";
import { createFeedbackDraftLaunch, createLaunchUrl } from "../../src/host";
import { createHandler } from "../../src/worker/handler";
import { libsqlTarget, migrate } from "../../src/cli/migrate";
import { libsqlDatabase } from "../../src/worker/libsql";
import { appDetailsContract } from "../worker/app-details-contract";
import { databaseContract } from "../worker/database-contract";
import { oidcStorageContract } from "../worker/oidc-storage-contract";
import { rollbackContract } from "../worker/rollback-contract";

// The libSQL adapter runs the D1 adapter's SQL on the same migrations, applied by cherami migrate.
const MIGRATIONS = "src/worker/d1/migrations";
const dir = mkdtempSync(join(tmpdir(), "cherami-libsql-"));
let client: Client | undefined;
let n = 0;

async function fresh(url: string) {
  client = createClient({ url });
  await migrate(libsqlTarget(client), MIGRATIONS);
  const opened = client;
  return {
    db: libsqlDatabase(opened),
    previous: previousDatabase(opened),
    deletePost: async (id: number) => {
      await opened.execute({ sql: "DELETE FROM posts WHERE id = ?", args: [id] });
    },
    refuseAttachment: async () => {
      await opened.execute(
        "CREATE TRIGGER refuse_app_details BEFORE INSERT ON post_app_details BEGIN SELECT RAISE(ABORT, 'test refusal'); END",
      );
    },
    count: async (table: string) => Number((await opened.execute(`SELECT COUNT(*) AS n FROM ${table}`)).rows[0]?.n),
  };
}

afterEach(() => client?.close());
afterAll(() => rmSync(dir, { recursive: true, force: true }));

databaseContract("libSQL in memory", () => fresh(":memory:"));
databaseContract("libSQL on a file", () => fresh(`file:${join(dir, `board-${n++}.db`)}`));
appDetailsContract("libSQL in memory", () => fresh(":memory:"));
appDetailsContract("libSQL on a file", () => fresh(`file:${join(dir, `board-${n++}.db`)}`));
oidcStorageContract(() => fresh(`file:${join(dir, `board-${n++}.db`)}`));
rollbackContract("libSQL", () => fresh(":memory:"));

it("keeps old schemas and custom adapters usable off, but refuses activation without capability or schema", async () => {
  client = createClient({ url: ":memory:" });
  for (const name of readdirSync(MIGRATIONS)
    .filter((file) => !file.startsWith("0007_"))
    .sort()) {
    await client.executeMultiple(readFileSync(join(MIGRATIONS, name), "utf8"));
  }
  const url = "https://example.test/feedback";
  const secret = "a-test-secret-with-at-least-thirty-two-bytes";
  const user = { id: "reporter", name: "Reporter" };
  const config = { name: "Lantern", url, host: { signInUrl: "https://example.test/sign-in?next={returnTo}" } };
  const database = libsqlDatabase(client);
  const { appDetails: _private, ...legacy } = database;
  const assets = { fetch: async () => new Response("home") };
  const body = (path: string, data: unknown, cookie = "") =>
    new Request(`${url}${path}`, {
      method: "POST",
      body: JSON.stringify(data),
      headers: { origin: "https://example.test", cookie, "content-type": "application/json" },
    });
  const off = createHandler(config, { database: legacy, assets, secret });
  const launch = await createLaunchUrl({ boardUrl: url, secret, user });
  const token = new URLSearchParams(new URL(launch).hash.slice(1)).get("launch");
  const signedIn = await off(body("/api/session/launch", { token }));
  expect(signedIn.status).toBe(200);
  const cookie = signedIn.headers.get("set-cookie")!.split(";")[0]!;
  expect((await off(body("/api/posts", { title: "Ordinary post" }, cookie))).status).toBe(201);
  expect(() => createHandler({ ...config, appDetails: true }, { database: legacy, assets, secret })).toThrow(
    /database adapter/,
  );

  const optedIn = createHandler({ ...config, appDetails: true }, { database, assets, secret });
  let registration: Response | undefined;
  await expect(
    createFeedbackDraftLaunch({
      boardUrl: url,
      secret,
      user,
      fields: [{ label: "Build", value: "sample-7" }],
      register: async (request) => {
        const response = await optedIn(request);
        registration = new Response(await response.text(), { status: response.status, headers: response.headers });
        return response;
      },
    }),
  ).rejects.toThrow(/could not be opened/);
  expect(registration?.status).toBe(503);
  expect(registration?.headers.get("cache-control")).toBe("private, no-store");
  expect(await registration?.json()).toEqual({ error: "app_details_unavailable" });
});
