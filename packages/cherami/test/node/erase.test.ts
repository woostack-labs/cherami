// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { createClient, type Client } from "@libsql/client";
import { Client as PgClient, Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { libsqlTarget, migrate, postgresTarget } from "../../src/cli/migrate";
import { erasePerson } from "../../src/host";
import { libsqlDatabase } from "../../src/worker/libsql";
import { postgresDatabase } from "../../src/worker/postgres";
import { s3Storage } from "../../src/worker/s3";
import { vercelBlobStorage } from "../../src/worker/vercel-blob";
import { eraseRoutes, TABLES } from "../worker/erase-routes";
import { createDatabase, POSTGRES_URL } from "./postgres";
import { S3_BUCKET, S3_KEYS, S3_REGION, startS3StandIn } from "./s3-stand-in";

// Erasing on libSQL and Postgres, with the S3 and Vercel Blob storages (D1 and R2 are in
// test/worker/erase.test.ts). No cloud service is called.
vi.mock("@vercel/blob", () => import("./blob-stand-in"));

let s3: Awaited<ReturnType<typeof startS3StandIn>>;
beforeAll(async () => {
  s3 = await startS3StandIn();
});
afterAll(() => s3.close());
const s3Files = () => s3Storage({ endpoint: s3.endpoint, region: S3_REGION, bucket: S3_BUCKET, ...S3_KEYS });

let client: Client | undefined;
afterEach(() => client?.close());
async function libsql() {
  const opened = createClient({ url: ":memory:" });
  client = opened;
  await migrate(libsqlTarget(opened), "src/worker/d1/migrations");
  return {
    db: libsqlDatabase(opened),
    rows: async (table: string) =>
      (await opened.execute(`SELECT * FROM ${table} ORDER BY 1`)).rows.map((row) => ({ ...row })),
  };
}
eraseRoutes("libSQL and an S3-compatible bucket", async () => ({ ...(await libsql()), storage: s3Files() }));
eraseRoutes("libSQL and Vercel Blob", async () => ({ ...(await libsql()), storage: vercelBlobStorage() }));

describe.skipIf(!POSTGRES_URL)("Postgres", () => {
  let database: Awaited<ReturnType<typeof createDatabase>> | undefined;
  let pool: Pool | undefined;
  afterAll(async () => {
    await pool?.end();
    await database?.drop();
  });
  eraseRoutes("Postgres and an S3-compatible bucket", async () => {
    if (!pool) {
      database = await createDatabase();
      const migrating = new PgClient({ connectionString: database.url });
      await migrating.connect();
      await migrate(postgresTarget(migrating), "src/worker/postgres/migrations");
      await migrating.end();
      pool = new Pool({ connectionString: database.url, max: 4 });
    } else {
      await pool.query(`TRUNCATE ${TABLES.join(", ")} CASCADE`);
    }
    const opened = pool;
    return {
      db: postgresDatabase(opened),
      storage: s3Files(),
      rows: async (table) => (await opened.query(`SELECT * FROM ${table} ORDER BY 1`)).rows,
    };
  });
});

describe("erasePerson", () => {
  const options = {
    boardUrl: "https://lantern.example/feedback",
    secret: "lantern-test-secret-0123456789-abcdefghij",
    userId: "lantern-maya",
  };

  it("doesn't take an older board's page for a finished erase", async () => {
    const page = async () => new Response("<html></html>", { headers: { "content-type": "text/html" } });
    await expect(erasePerson({ ...options, send: page })).rejects.toThrow(
      "the board didn't confirm the erase: 200 no answer from the erase route",
    );
  });

  it("refuses a missing user ID before it calls the board", async () => {
    const send = vi.fn<() => Promise<Response>>();
    await expect(erasePerson({ ...options, userId: "", send })).rejects.toThrow("userId must be 1 to 255 characters");
    expect(send).not.toHaveBeenCalled();
  });
});
