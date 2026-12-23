// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { APP_DETAILS_PRUNE_LIMIT, decodeAppDetails, type AppDetailsRecords } from "../app-details";
import { NOT_ERASED } from "./erasure";
import type { SqlDatabase } from "./index";

const WALL_MS = "(CAST(strftime('%s', 'now') AS INTEGER) * 1000 + CAST(substr(strftime('%f', 'now'), 4) AS INTEGER))";

export function sqliteAppDetails(db: SqlDatabase, createPost: AppDetailsRecords["createPost"]): AppDetailsRecords {
  return {
    createPost,
    async stage({ boardUrl, launchId, subject, expiresAt, fields }, credential) {
      const result = await db
        .prepare(
          `INSERT INTO feedback_draft_stage (board_url, launch_id, subject, expires_at, fields)
         SELECT ?, ?, ?, ?, ? WHERE ? > ${WALL_MS}${credential ? ` AND ${NOT_ERASED}` : ""}
         ON CONFLICT (board_url, launch_id) DO NOTHING`,
        )
        .bind(
          boardUrl,
          launchId,
          subject,
          expiresAt,
          JSON.stringify(fields),
          expiresAt,
          ...(credential ? [credential.personHash, credential.issuedAt] : []),
        )
        .run();
      return result.meta.changes === 1;
    },
    async claim({ boardUrl, launchId, subject }, now) {
      const match = `WHERE board_url = ? AND launch_id = ? AND subject = ?
                     AND fields IS NOT NULL AND expires_at > MAX(?, ${WALL_MS})`;
      const args = [boardUrl, launchId, subject, now];
      // A write batch is serialized. Release the SELECT only if the matching clear won, including
      // the fresh cutoff at the UPDATE. A failed claim never returns the payload.
      const [selected, cleared] = await db.batch<{ fields: string; expires_at: number }>([
        db.prepare(`SELECT fields, expires_at FROM feedback_draft_stage ${match}`).bind(...args),
        db.prepare(`UPDATE feedback_draft_stage SET fields = NULL ${match} RETURNING expires_at`).bind(...args),
      ]);
      const row = selected?.results[0];
      return cleared?.results.length && row && row.expires_at > Date.now() ? decodeAppDetails(row.fields) : null;
    },
    async read(postId, sessionHash, now) {
      const row = await db
        .prepare(
          `SELECT d.fields, d.expires_at FROM post_app_details d JOIN posts p ON p.id = d.post_id
         WHERE d.post_id = ? AND d.expires_at > MAX(?, ${WALL_MS})
         AND EXISTS (SELECT 1 FROM sessions WHERE id_hash = ? AND expires_at > MAX(?, ${WALL_MS}))`,
        )
        .bind(postId, now, sessionHash, now)
        .first<{ fields: string; expires_at: number }>();
      return row && row.expires_at > Date.now() ? decodeAppDetails(row.fields) : null;
    },
    async check() {
      await db.batch([
        db.prepare("SELECT board_url, launch_id, subject, expires_at, fields FROM feedback_draft_stage WHERE 0"),
        db.prepare("SELECT post_id, expires_at, fields FROM post_app_details WHERE 0"),
      ]);
    },
    async prune(now) {
      await db.batch([
        db
          .prepare(
            `DELETE FROM feedback_draft_stage WHERE (board_url, launch_id) IN (
             SELECT board_url, launch_id FROM feedback_draft_stage WHERE expires_at <= ? ORDER BY expires_at LIMIT ?
           )`,
          )
          .bind(now, APP_DETAILS_PRUNE_LIMIT),
        db
          .prepare(
            `DELETE FROM post_app_details WHERE post_id IN (
             SELECT post_id FROM post_app_details WHERE expires_at <= ? ORDER BY expires_at LIMIT ?
           )`,
          )
          .bind(now, APP_DETAILS_PRUNE_LIMIT),
      ]);
    },
  };
}
