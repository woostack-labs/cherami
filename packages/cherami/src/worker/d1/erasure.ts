// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import type { ErasureRecords } from "../erasure";
import type { SqlDatabase } from "./index";

type Kind = "user" | "post" | "comment";

/** The id for a new user, post or comment: above every one there is, and every one deleted. */
export const nextId = (kind: Kind) =>
  `(SELECT 1 + MAX(COALESCE((SELECT MAX(id) FROM ${kind}s), 0),
                   COALESCE((SELECT last_id FROM erased_ids WHERE kind = '${kind}'), 0)))`;

/** A condition with two parameters, a person's hash and when a credential was issued. */
export const NOT_ERASED = "NOT EXISTS (SELECT 1 FROM erased_people WHERE person_hash = ? AND erased_at >= ?)";

const PERSON = "(SELECT id FROM users WHERE host_user_id = ?)";
const NOBODY = "(SELECT id FROM users WHERE host_user_id = '')";
/** Run before deleting any: keeps `nextId` above the ids there are now. */
export const keepId = (kind: Kind) =>
  `INSERT INTO erased_ids (kind, last_id) SELECT '${kind}', COALESCE(MAX(id), 0) FROM ${kind}s WHERE true
   ON CONFLICT (kind) DO UPDATE SET last_id = MAX(last_id, excluded.last_id)`;

export function sqliteErasure(db: SqlDatabase): ErasureRecords {
  return {
    async erase({ hostUserId, personHash, erasedAt, expiresAt, actorName }) {
      const run = (sql: string, ...values: unknown[]) => db.prepare(sql).bind(...values);
      // One batch is one transaction. Deleting a post or a user takes what hangs on it along.
      await db.batch([
        run(
          `INSERT INTO erased_people (person_hash, erased_at, expires_at) VALUES (?, ?, ?)
           ON CONFLICT (person_hash) DO UPDATE SET erased_at = MAX(erased_at, excluded.erased_at),
             expires_at = MAX(expires_at, excluded.expires_at)`,
          personHash,
          erasedAt,
          expiresAt,
        ),
        run(
          `INSERT INTO erased_files (id) SELECT id FROM post_images
           WHERE deleted_at IS NULL AND (uploader_id = ${PERSON} OR post_id IN (SELECT id FROM posts WHERE author_id = ${PERSON}))
           ON CONFLICT DO NOTHING`,
          hostUserId,
          hostUserId,
        ),
        run(
          `INSERT INTO users (id, host_user_id, display_name) SELECT ${nextId("user")}, '', ?
           WHERE EXISTS (SELECT 1 FROM users WHERE host_user_id = ?)
           ON CONFLICT (host_user_id) DO UPDATE SET display_name = excluded.display_name`,
          actorName,
          hostUserId,
        ),
        run(`UPDATE moderation_events SET actor_id = ${NOBODY} WHERE actor_id = ${PERSON}`, hostUserId),
        run(`UPDATE comments SET hidden_by = ${NOBODY} WHERE hidden_by = ${PERSON}`, hostUserId),
        run(`UPDATE post_images SET removed_by = ${NOBODY} WHERE removed_by = ${PERSON}`, hostUserId),
        run(
          `DELETE FROM rate_limits WHERE key LIKE '%:' || ${PERSON} OR instr(key, ':' || ?) > 0`,
          hostUserId,
          personHash,
        ),
        run("DELETE FROM feedback_draft_stage WHERE subject = ?", hostUserId),
        run(keepId("post")),
        run(keepId("user")),
        run(keepId("comment")),
        run(`DELETE FROM posts WHERE author_id = ${PERSON}`, hostUserId),
        run("DELETE FROM users WHERE host_user_id = ?", hostUserId),
      ]);
    },

    async signIn(user, { personHash, issuedAt }, now) {
      const row = await db
        .prepare(
          `INSERT INTO users (id, host_user_id, display_name, created_at, updated_at)
           SELECT ${nextId("user")}, ?, ?, ?, ? WHERE ${NOT_ERASED}
           ON CONFLICT (host_user_id) DO UPDATE SET display_name = excluded.display_name, updated_at = excluded.updated_at
           RETURNING id`,
        )
        .bind(user.hostUserId, user.displayName, now, now, personHash, issuedAt)
        .first<{ id: number }>();
      return row?.id ?? null;
    },

    async files() {
      const [found] = await db.batch<{ id: string }>([db.prepare("SELECT id FROM erased_files LIMIT 1000")]);
      return (found?.results ?? []).map((row) => row.id);
    },

    async forgetFiles(ids) {
      await db
        .prepare("DELETE FROM erased_files WHERE id IN (SELECT value FROM json_each(?))")
        .bind(JSON.stringify(ids))
        .run();
    },
  };
}
