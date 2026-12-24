// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { APP_DETAILS_PRUNE_LIMIT, decodeAppDetails, type AppDetailsRecords } from "../app-details";
import { erasedSince } from "./erasure";
import type { PostgresQueryable } from "./index";

const WALL_MS = "(EXTRACT(EPOCH FROM clock_timestamp()) * 1000)";

export function postgresAppDetails(
  pool: PostgresQueryable,
  transaction: <T>(work: (client: PostgresQueryable) => Promise<T>) => Promise<T>,
  createPost: AppDetailsRecords["createPost"],
): AppDetailsRecords {
  return {
    createPost,
    async stage({ boardUrl, launchId, subject, expiresAt, fields }, credential) {
      const insert = (client: PostgresQueryable) =>
        client.query(
          `INSERT INTO feedback_draft_stage (board_url, launch_id, subject, expires_at, fields)
           SELECT $1, $2, $3, $4::bigint, $5 WHERE $4::bigint > ${WALL_MS}
           ON CONFLICT (board_url, launch_id) DO NOTHING`,
          [boardUrl, launchId, subject, expiresAt, JSON.stringify(fields)],
        );
      if (!credential) return (await insert(pool)).rowCount === 1;
      return transaction(async (client) => {
        if (await erasedSince(client, credential)) return false;
        return (await insert(client)).rowCount === 1;
      });
    },
    async claim({ boardUrl, launchId, subject }, now) {
      const match = `WHERE board_url = $1 AND launch_id = $2 AND subject = $3
                     AND fields IS NOT NULL AND expires_at > GREATEST($4::bigint, ${WALL_MS})`;
      const args = [boardUrl, launchId, subject, now];
      const row = await transaction(async (client) => {
        const {
          rows: [selected],
        } = await client.query(`SELECT fields, expires_at FROM feedback_draft_stage ${match} FOR UPDATE`, args);
        if (!selected) return null;
        const cleared = await client.query(`UPDATE feedback_draft_stage SET fields = NULL ${match}`, args);
        return cleared.rowCount === 1 ? selected : null;
      });
      return row && Number(row.expires_at) > Date.now() ? decodeAppDetails(String(row.fields)) : null;
    },
    async read(postId, sessionHash, now) {
      const {
        rows: [row],
      } = await pool.query(
        `SELECT d.fields, d.expires_at FROM post_app_details d JOIN posts p ON p.id = d.post_id
         WHERE d.post_id = $1 AND d.expires_at > GREATEST($3::bigint, ${WALL_MS})
         AND EXISTS (SELECT 1 FROM sessions WHERE id_hash = $2 AND expires_at > GREATEST($3::bigint, ${WALL_MS}))`,
        [postId, sessionHash, now],
      );
      return row && Number(row.expires_at) > Date.now() ? decodeAppDetails(String(row.fields)) : null;
    },
    async check() {
      await pool.query(
        "SELECT board_url, launch_id, subject, expires_at, fields FROM feedback_draft_stage WHERE FALSE",
      );
      await pool.query("SELECT post_id, expires_at, fields FROM post_app_details WHERE FALSE");
    },
    async prune(now) {
      await transaction(async (client) => {
        await client.query(
          `DELETE FROM feedback_draft_stage WHERE (board_url, launch_id) IN (
             SELECT board_url, launch_id FROM feedback_draft_stage WHERE expires_at <= $1 ORDER BY expires_at LIMIT $2
           )`,
          [now, APP_DETAILS_PRUNE_LIMIT],
        );
        await client.query(
          `DELETE FROM post_app_details WHERE post_id IN (
             SELECT post_id FROM post_app_details WHERE expires_at <= $1 ORDER BY expires_at LIMIT $2
           )`,
          [now, APP_DETAILS_PRUNE_LIMIT],
        );
      });
    },
  };
}
