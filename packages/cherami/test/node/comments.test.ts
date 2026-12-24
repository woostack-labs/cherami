// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import type { Pool } from "pg";
import { describe } from "vitest";
import { postgresDatabase } from "../../src/worker/postgres";
import { commentRoutes } from "../worker/comments-contract";
import { POSTGRES_URL } from "./postgres";
import { migratedLibsql, migratedPostgres } from "./shared";

// Comments through the routes on libSQL and Postgres (D1's run in test/worker/comments.test.ts).
commentRoutes("libSQL", migratedLibsql);

describe.skipIf(!POSTGRES_URL)("Postgres", () => {
  let pool: Pool | undefined;
  commentRoutes("Postgres", async () => {
    if (!pool) {
      pool = await migratedPostgres();
    } else {
      await pool.query(
        "TRUNCATE comments, post_images, users, posts, votes, handoff_tokens, sessions, rate_limits, moderation_events RESTART IDENTITY CASCADE",
      );
    }
    return { db: postgresDatabase(pool) };
  });
});
