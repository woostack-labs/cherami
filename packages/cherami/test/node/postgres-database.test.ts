// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { postgresDatabase as previousDatabase } from "cherami-previous";
import { Client, Pool } from "pg";
import { afterAll, describe } from "vitest";
import { migrate, postgresTarget } from "../../src/cli/migrate";
import { postgresDatabase } from "../../src/worker/postgres";
import { appDetailsContract } from "../worker/app-details-contract";
import { databaseContract } from "../worker/database-contract";
import { oidcStorageContract } from "../worker/oidc-storage-contract";
import { rollbackContract } from "../worker/rollback-contract";
import { createDatabase, POSTGRES_URL } from "./postgres";

// The Postgres adapter on a real server, on its own migrations applied by cherami migrate. One
// database per run; each test starts from empty tables. The pool has several connections, so the
// contract's concurrent cases really run at once.
const MIGRATIONS = "src/worker/postgres/migrations";

describe.skipIf(!POSTGRES_URL)("Postgres", () => {
  let database: Awaited<ReturnType<typeof createDatabase>> | undefined;
  let pool: Pool | undefined;

  async function fresh() {
    if (!pool) {
      database = await createDatabase();
      const client = new Client({ connectionString: database.url });
      await client.connect();
      await migrate(postgresTarget(client), MIGRATIONS);
      await client.end();
      pool = new Pool({ connectionString: database.url, max: 10 });
    } else {
      await pool.query(
        "TRUNCATE oidc_transactions, feedback_draft_stage, comments, post_images, users, posts, votes, handoff_tokens, sessions, rate_limits, moderation_events RESTART IDENTITY CASCADE",
      );
      await pool.query("ALTER TABLE post_app_details DROP CONSTRAINT IF EXISTS refuse_app_details");
      await pool.query("UPDATE cherami_auth_store SET binding = NULL WHERE id = 1");
    }
    const opened = pool;
    return {
      db: postgresDatabase(opened),
      previous: previousDatabase(opened),
      deletePost: async (id: number) => {
        await opened.query("DELETE FROM posts WHERE id = $1", [id]);
      },
      refuseAttachment: async () => {
        await opened.query("ALTER TABLE post_app_details ADD CONSTRAINT refuse_app_details CHECK (FALSE)");
      },
      count: async (table: string) => Number((await opened.query(`SELECT COUNT(*) AS n FROM ${table}`)).rows[0]?.n),
    };
  }

  afterAll(async () => {
    await pool?.end();
    await database?.drop();
  });

  databaseContract("Postgres", fresh);
  appDetailsContract("Postgres", fresh);
  oidcStorageContract(fresh);
  rollbackContract("Postgres", fresh);
});
