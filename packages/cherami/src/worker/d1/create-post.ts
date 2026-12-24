// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import type { AppDetail } from "../../host/app-details";
import { APP_DETAILS_TTL } from "../app-details";
import { IMAGE_UPLOAD_TTL, InvalidImages } from "../database";
import { IMAGES_PER_POST } from "../images";
import type { PostInput } from "../posts";
import { nextId } from "./erasure";
import type { SqlDatabase } from "./index";

/** An image the author may attach: their own, unattached, not expired (before ?) and not being deleted. */
const ATTACHABLE = "uploader_id = ? AND post_id IS NULL AND claimed_at IS NULL AND created_at > ?";

export async function insertPost(
  db: SqlDatabase,
  authorId: number,
  input: PostInput,
  now: number,
  fields?: AppDetail[],
) {
  if (fields && !fields.length) throw new Error("missing app details");
  const images = input.images ?? [];
  if (images.length > IMAGES_PER_POST) throw new InvalidImages();
  const allAttachable = async () => {
    const row = await db
      .prepare(`SELECT COUNT(*) AS n FROM post_images WHERE id IN (SELECT value FROM json_each(?)) AND ${ATTACHABLE}`)
      .bind(JSON.stringify(images), authorId, now - IMAGE_UPLOAD_TTL)
      .first<{ n: number }>();
    return row?.n === images.length;
  };
  if (images.length && !(await allAttachable())) throw new InvalidImages();
  // One batch is one transaction: the post, its images and its author's vote are written
  // together or not at all. UPDATE leaves last_insert_rowid() alone, so it stays the post's id
  // until the vote is inserted.
  const attach = images.map((id, position) =>
    db
      .prepare(`UPDATE post_images SET post_id = last_insert_rowid(), position = ? WHERE id = ? AND ${ATTACHABLE}`)
      .bind(position, id, authorId, now - IMAGE_UPLOAD_TTL),
  );
  // If an image was claimed for deletion since the check above, setting the title to null
  // breaks its NOT NULL constraint, which rolls the whole batch back.
  const guard = images.length
    ? [
        db
          .prepare(
            `UPDATE posts SET title = NULL WHERE id = last_insert_rowid()
             AND (SELECT COUNT(*) FROM post_images WHERE post_id = last_insert_rowid()) <> ?`,
          )
          .bind(images.length),
      ]
    : [];
  const statements = [
    db
      .prepare(
        `INSERT INTO posts (id, title, details, author_id, created_at, updated_at) VALUES (${nextId("post")}, ?, ?, ?, ?, ?) RETURNING id`,
      )
      .bind(input.title, input.details, authorId, now, now),
    ...attach,
    ...guard,
    // The sidecar is WITHOUT ROWID: its insert does not replace the post's last_insert_rowid().
    ...(fields
      ? [
          db
            .prepare("INSERT INTO post_app_details (post_id, expires_at, fields) VALUES (last_insert_rowid(), ?, ?)")
            .bind(now + APP_DETAILS_TTL, JSON.stringify(fields)),
          db.prepare(
            `UPDATE posts SET title = NULL WHERE id = last_insert_rowid()
         AND NOT EXISTS (SELECT 1 FROM post_app_details WHERE post_id = last_insert_rowid())`,
          ),
        ]
      : []),
    db
      .prepare("INSERT INTO votes (post_id, user_id, created_at) VALUES (last_insert_rowid(), ?, ?)")
      .bind(authorId, now),
  ];
  let inserted;
  try {
    [inserted] = await db.batch<{ id: number }>(statements);
  } catch (error) {
    // The batch rolled back. If an image stopped being attachable meanwhile (a prune claimed
    // it), that was the guard: the post loses the race like any refused image.
    if (images.length && !(await allAttachable())) throw new InvalidImages();
    throw error;
  }
  const id = inserted?.results[0]?.id;
  if (id === undefined) throw new Error("post insert returned no row");
  return id;
}
