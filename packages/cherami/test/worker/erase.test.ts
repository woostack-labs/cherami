// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { env } from "cloudflare:test";
import { d1Database } from "../../src/worker/d1";
import { r2Storage } from "../../src/worker/storage";
import { eraseRoutes, TABLES } from "./erase-routes";

eraseRoutes("D1 and R2", async () => {
  await env.DB.batch(TABLES.map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
  return {
    db: d1Database(env.DB),
    storage: r2Storage(env.IMAGES),
    rows: async (table) => (await env.DB.prepare(`SELECT * FROM ${table} ORDER BY 1`).all()).results,
  };
});
