// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { env } from "cloudflare:test";
import { d1Database } from "../../src/worker/d1";
import { commentRoutes } from "./comments-contract";
import { emptyDatabase } from "./shared";

commentRoutes("D1", async () => {
  await emptyDatabase();
  return { db: d1Database(env.DB) };
});
