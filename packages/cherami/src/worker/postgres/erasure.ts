// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import type { ErasureRecords, IssuedCredential } from "../erasure";
import type { PostgresQueryable } from "./index";

/** Runs one statement with `?` parameters and returns its rows, bigints as numbers. */
type Query = <T>(db: PostgresQueryable, sql: string, values?: unknown[]) => Promise<T[]>;

/**
 * Makes an erase and anything that could store the person again take turns, until the transaction
 * ends. Without it, a sign-in that began before an erase committed would see no trace of it.
 */
const lockPerson = (db: PostgresQueryable, personHash: string) =>
  db.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [personHash]);

/** Whether the person was erased at or after a credential's issue. Holds an erase off until the transaction ends. */
export async function erasedSince(db: PostgresQueryable, { personHash, issuedAt }: IssuedCredential) {
  await lockPerson(db, personHash);
  const found = await db.query("SELECT 1 FROM erased_people WHERE person_hash = $1 AND erased_at >= $2", [
    personHash,
    issuedAt,
  ]);
  return found.rows.length > 0;
}

export const UPSERT_USER = `INSERT INTO users (host_user_id, display_name, created_at, updated_at) VALUES (?, ?, ?, ?)
  ON CONFLICT (host_user_id) DO UPDATE SET display_name = excluded.display_name, updated_at = excluded.updated_at
  RETURNING id`;

export function postgresErasure(
  pool: PostgresQueryable,
  query: Query,
  transaction: <T>(work: (db: PostgresQueryable) => Promise<T>) => Promise<T>,
): ErasureRecords {
  return {
    erase: ({ hostUserId, personHash, erasedAt, expiresAt, actorName }) =>
      transaction(async (db) => {
        const run = <T>(sql: string, ...values: unknown[]) => query<T>(db, sql, values);
        await lockPerson(db, personHash);
        await run(
          `INSERT INTO erased_people (person_hash, erased_at, expires_at) VALUES (?, ?, ?)
           ON CONFLICT (person_hash) DO UPDATE SET erased_at = GREATEST(erased_people.erased_at, excluded.erased_at),
             expires_at = GREATEST(erased_people.expires_at, excluded.expires_at)`,
          personHash,
          erasedAt,
          expiresAt,
        );
        await run("DELETE FROM feedback_draft_stage WHERE subject = ?", hostUserId);
        await run("DELETE FROM rate_limits WHERE strpos(key, ':' || ?::text) > 0", personHash);
        // The row lock waits for the person's writes under way; later ones find no user and fail.
        const [person] = await run<{ id: number }>(
          "SELECT id FROM users WHERE host_user_id = ? FOR UPDATE",
          hostUserId,
        );
        if (!person) return;
        const { id } = person;
        await run(
          `INSERT INTO erased_files (id) SELECT id FROM post_images
           WHERE deleted_at IS NULL AND (uploader_id = ? OR post_id IN (SELECT id FROM posts WHERE author_id = ?))
           ON CONFLICT DO NOTHING`,
          id,
          id,
        );
        const [nobody] = await run<{ id: number }>(
          `INSERT INTO users (host_user_id, display_name) VALUES ('', ?)
           ON CONFLICT (host_user_id) DO UPDATE SET display_name = excluded.display_name RETURNING id`,
          actorName,
        );
        await run("UPDATE moderation_events SET actor_id = ? WHERE actor_id = ?", nobody!.id, id);
        await run("UPDATE comments SET hidden_by = ? WHERE hidden_by = ?", nobody!.id, id);
        await run("UPDATE post_images SET removed_by = ? WHERE removed_by = ?", nobody!.id, id);
        await run("DELETE FROM rate_limits WHERE key LIKE '%:' || ?::text", String(id));
        // Deleting a post or a user takes what hangs on it along.
        await run("DELETE FROM posts WHERE author_id = ?", id);
        await run("DELETE FROM users WHERE id = ?", id);
      }),

    signIn: (user, credential, now) =>
      transaction(async (db) => {
        if (await erasedSince(db, credential)) return null;
        const [row] = await query<{ id: number }>(db, UPSERT_USER, [user.hostUserId, user.displayName, now, now]);
        return row!.id;
      }),

    files: async () =>
      (await query<{ id: string }>(pool, "SELECT id FROM erased_files LIMIT 1000")).map((row) => row.id),

    async forgetFiles(ids) {
      await query(pool, "DELETE FROM erased_files WHERE id = ANY(?::text[])", [ids]);
    },
  };
}
