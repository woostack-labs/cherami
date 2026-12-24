import { n as brandUrl, o as resolveConfig } from "./resolve-CIUAMTFE.js";
import { C as postPage, D as timelineEventsParams, E as timelineEvent, M as PUBLIC_EVENT_KINDS, N as queryWords, O as timelineEventsSql, S as imageRecord, T as sqlDatabase, _ as decodeCommentCursor, a as SignInUnavailable, b as history, c as EVENTS_SQL, d as claimable, f as commentColumns, g as d1Database, h as commentRecord, i as InvalidHandoff, j as decodeAppDetails, k as oidcStorage, l as IMAGES_SQL, m as commentPage, n as createApp, o as COMMENT_COUNT_SQL, p as commentListSql, r as jwtAuth, s as COMMENT_SQL, t as createHandler, u as IMAGE_EVENTS_SQL, v as decodeCursor, w as postState, x as imageCountColumn, y as detail } from "./handler-CIJvzkD5.js";
import { a as InvalidCursor, c as TRENDING_WINDOW, i as IMAGE_UPLOAD_TTL, n as IMAGE_DELETE_AFTER, o as InvalidImages, r as IMAGE_UNDO_WINDOW, s as TIMELINE_EVENTS_MAX } from "./database-BM_T7Pre.js";
import { n as r2Storage } from "./storage-DmpbnyP2.js";
// src/worker/factory.ts
/**
* A host's board Worker: `export default createWorker(config)` in the host's Worker entry.
* The config is the host's `cherami.config.ts`, checked once when the Worker starts. Local brand
* files are served from /brand/, where `cherami build` copies them beside the prebuilt UI.
* Pass `adapters` to replace the built-in D1 database or signed-token sign-in. It's the Cloudflare
* entry to the same routes `createHandler` serves anywhere else.
*/
function createWorker(config, adapters = {}) {
	const app = createApp(adapters, resolveConfig(config, brandUrl));
	return { fetch: (request, env, ctx) => app.fetch(request, env, ctx) };
}
// src/worker/libsql/index.ts
/**
* The libSQL database adapter, for a local SQLite file or a Turso database. It runs the D1
* adapter's SQL (the two are both SQLite) and uses the same migrations, applied with
* `cherami migrate`. A batch is one write transaction, as in D1.
*/
function libsqlDatabase(client) {
	const statement = (sql, args = []) => ({
		sql,
		args,
		bind: (...values) => statement(sql, values),
		first: async () => (await client.execute({
			sql,
			args
		})).rows[0] ?? null,
		run: async () => ({ meta: { changes: (await client.execute({
			sql,
			args
		})).rowsAffected } })
	});
	return sqlDatabase({
		prepare: (sql) => statement(sql),
		async batch(statements) {
			return (await client.batch(statements.map(({ sql, args }) => ({
				sql,
				args
			})), "write")).map((result) => ({ results: Array.from(result.rows) }));
		}
	});
}
// src/worker/postgres/erasure.ts
/**
* Makes an erase and anything that could store the person again take turns, until the transaction
* ends. Without it, a sign-in that began before an erase committed would see no trace of it.
*/
const lockPerson = (db, personHash) => db.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [personHash]);
/** Whether the person was erased at or after a credential's issue. Holds an erase off until the transaction ends. */
async function erasedSince(db, { personHash, issuedAt }) {
	await lockPerson(db, personHash);
	return (await db.query("SELECT 1 FROM erased_people WHERE person_hash = $1 AND erased_at >= $2", [personHash, issuedAt])).rows.length > 0;
}
const UPSERT_USER = `INSERT INTO users (host_user_id, display_name, created_at, updated_at) VALUES (?, ?, ?, ?)
  ON CONFLICT (host_user_id) DO UPDATE SET display_name = excluded.display_name, updated_at = excluded.updated_at
  RETURNING id`;
function postgresErasure(pool, query, transaction) {
	return {
		erase: ({ hostUserId, personHash, erasedAt, expiresAt, actorName }) => transaction(async (db) => {
			const run = (sql, ...values) => query(db, sql, values);
			await lockPerson(db, personHash);
			await run(`INSERT INTO erased_people (person_hash, erased_at, expires_at) VALUES (?, ?, ?)
           ON CONFLICT (person_hash) DO UPDATE SET erased_at = GREATEST(erased_people.erased_at, excluded.erased_at),
             expires_at = GREATEST(erased_people.expires_at, excluded.expires_at)`, personHash, erasedAt, expiresAt);
			await run("DELETE FROM feedback_draft_stage WHERE subject = ?", hostUserId);
			await run("DELETE FROM rate_limits WHERE strpos(key, ':' || ?::text) > 0", personHash);
			const [person] = await run("SELECT id FROM users WHERE host_user_id = ? FOR UPDATE", hostUserId);
			if (!person) return;
			const { id } = person;
			await run(`INSERT INTO erased_files (id) SELECT id FROM post_images
           WHERE deleted_at IS NULL AND (uploader_id = ? OR post_id IN (SELECT id FROM posts WHERE author_id = ?))
           ON CONFLICT DO NOTHING`, id, id);
			const [nobody] = await run(`INSERT INTO users (host_user_id, display_name) VALUES ('', ?)
           ON CONFLICT (host_user_id) DO UPDATE SET display_name = excluded.display_name RETURNING id`, actorName);
			await run("UPDATE moderation_events SET actor_id = ? WHERE actor_id = ?", nobody.id, id);
			await run("UPDATE comments SET hidden_by = ? WHERE hidden_by = ?", nobody.id, id);
			await run("UPDATE post_images SET removed_by = ? WHERE removed_by = ?", nobody.id, id);
			await run("DELETE FROM rate_limits WHERE key LIKE '%:' || ?::text", String(id));
			await run("DELETE FROM posts WHERE author_id = ?", id);
			await run("DELETE FROM users WHERE id = ?", id);
		}),
		signIn: (user, credential, now) => transaction(async (db) => {
			if (await erasedSince(db, credential)) return null;
			const [row] = await query(db, UPSERT_USER, [
				user.hostUserId,
				user.displayName,
				now,
				now
			]);
			return row.id;
		}),
		files: async () => (await query(pool, "SELECT id FROM erased_files LIMIT 1000")).map((row) => row.id),
		async forgetFiles(ids) {
			await query(pool, "DELETE FROM erased_files WHERE id = ANY(?::text[])", [ids]);
		}
	};
}
// src/worker/postgres/app-details.ts
const WALL_MS = "(EXTRACT(EPOCH FROM clock_timestamp()) * 1000)";
function postgresAppDetails(pool, transaction, createPost) {
	return {
		createPost,
		async stage({ boardUrl, launchId, subject, expiresAt, fields }, credential) {
			const insert = (client) => client.query(`INSERT INTO feedback_draft_stage (board_url, launch_id, subject, expires_at, fields)
           SELECT $1, $2, $3, $4::bigint, $5 WHERE $4::bigint > ${WALL_MS}
           ON CONFLICT (board_url, launch_id) DO NOTHING`, [
				boardUrl,
				launchId,
				subject,
				expiresAt,
				JSON.stringify(fields)
			]);
			if (!credential) return (await insert(pool)).rowCount === 1;
			return transaction(async (client) => {
				if (await erasedSince(client, credential)) return false;
				return (await insert(client)).rowCount === 1;
			});
		},
		async claim({ boardUrl, launchId, subject }, now) {
			const match = `WHERE board_url = $1 AND launch_id = $2 AND subject = $3
                     AND fields IS NOT NULL AND expires_at > GREATEST($4::bigint, ${WALL_MS})`;
			const args = [
				boardUrl,
				launchId,
				subject,
				now
			];
			const row = await transaction(async (client) => {
				const { rows: [selected] } = await client.query(`SELECT fields, expires_at FROM feedback_draft_stage ${match} FOR UPDATE`, args);
				if (!selected) return null;
				return (await client.query(`UPDATE feedback_draft_stage SET fields = NULL ${match}`, args)).rowCount === 1 ? selected : null;
			});
			return row && Number(row.expires_at) > Date.now() ? decodeAppDetails(String(row.fields)) : null;
		},
		async read(postId, sessionHash, now) {
			const { rows: [row] } = await pool.query(`SELECT d.fields, d.expires_at FROM post_app_details d JOIN posts p ON p.id = d.post_id
         WHERE d.post_id = $1 AND d.expires_at > GREATEST($3::bigint, ${WALL_MS})
         AND EXISTS (SELECT 1 FROM sessions WHERE id_hash = $2 AND expires_at > GREATEST($3::bigint, ${WALL_MS}))`, [
				postId,
				sessionHash,
				now
			]);
			return row && Number(row.expires_at) > Date.now() ? decodeAppDetails(String(row.fields)) : null;
		},
		async check() {
			await pool.query("SELECT board_url, launch_id, subject, expires_at, fields FROM feedback_draft_stage WHERE FALSE");
			await pool.query("SELECT post_id, expires_at, fields FROM post_app_details WHERE FALSE");
		},
		async prune(now) {
			await transaction(async (client) => {
				await client.query(`DELETE FROM feedback_draft_stage WHERE (board_url, launch_id) IN (
             SELECT board_url, launch_id FROM feedback_draft_stage WHERE expires_at <= $1 ORDER BY expires_at LIMIT $2
           )`, [now, 100]);
				await client.query(`DELETE FROM post_app_details WHERE post_id IN (
             SELECT post_id FROM post_app_details WHERE expires_at <= $1 ORDER BY expires_at LIMIT $2
           )`, [now, 100]);
			});
		}
	};
}
// src/worker/postgres/index.ts
const INT8 = 20;
const BOOL = 16;
const AZ = "'ABCDEFGHIJKLMNOPQRSTUVWXYZ'";
const az = "'abcdefghijklmnopqrstuvwxyz'";
/**
* The Postgres database adapter, for Neon, Supabase or any Postgres, over a `pg` Pool. Its schema
* lives in ./migrations, the same tables as the SQLite migrations, applied with `cherami migrate`.
* It never names a prepared statement, so it works through transaction-mode poolers (Neon's
* pooled URL, Supabase's pooler). Writes that must happen together run in one transaction.
*/
function postgresDatabase(pool) {
	const query = async (db, sql, values = []) => rows(await db.query(numbered(sql), values));
	const first = async (sql, values = []) => (await query(pool, sql, values))[0] ?? null;
	const oidc = oidcStorage(first, (sql, args) => query(pool, sql, args), (error) => error instanceof Error && "code" in error && error.code === "42P01");
	const findComment = async (id) => {
		const row = await first(COMMENT_SQL, [id]);
		return row ? commentRecord(row) : null;
	};
	async function transaction(work) {
		const client = await pool.connect();
		let broken = false;
		try {
			await client.query("BEGIN");
			const result = await work(client);
			await client.query("COMMIT");
			return result;
		} catch (error) {
			await client.query("ROLLBACK").catch(() => broken = true);
			throw error;
		} finally {
			client.release(broken);
		}
	}
	async function createPost(authorId, input, now, fields) {
		const images = input.images ?? [];
		if (images.length > 4) throw new InvalidImages();
		const post = await getPost(pool, await transaction(async (db) => {
			const [inserted] = await query(db, "INSERT INTO posts (title, details, author_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?) RETURNING id", [
				input.title,
				input.details,
				authorId,
				now,
				now
			]);
			if (!inserted) throw new Error("post insert returned no row");
			if (images.length) {
				if ((await query(db, `UPDATE post_images SET post_id = ?, position = array_position(?::text[], id) - 1
           WHERE id = ANY(?::text[]) AND uploader_id = ? AND post_id IS NULL AND claimed_at IS NULL AND created_at > ?
           RETURNING id`, [
					inserted.id,
					images,
					images,
					authorId,
					now - 36e5
				])).length !== images.length) throw new InvalidImages();
			}
			if (fields) {
				if (!fields.length) throw new Error("missing app details");
				if (!(await query(db, "INSERT INTO post_app_details (post_id, expires_at, fields) VALUES (?, ?, ?) RETURNING post_id", [
					inserted.id,
					now + 7776e6,
					JSON.stringify(fields)
				])).length) throw new Error("app details insert returned no row");
			}
			await query(db, "INSERT INTO votes (post_id, user_id, created_at) VALUES (?, ?, ?)", [
				inserted.id,
				authorId,
				now
			]);
			return inserted.id;
		}), authorId, false);
		if (!post) throw new Error("new post not found");
		return post;
	}
	return {
		oidc,
		listPosts: (postQuery) => listPosts(pool, postQuery),
		getPost: (id, viewerId, options) => getPost(pool, id, viewerId, options?.includeHidden ?? false),
		async moderatePost(id, actorId, change, now) {
			const sets = [];
			const setValues = [];
			const differs = [];
			const differValues = [];
			const events = [];
			const field = (column, value) => {
				sets.push(`${column} = ?`);
				setValues.push(value);
				differs.push(`${column} <> ?`);
				differValues.push(value);
			};
			if (change.status !== void 0) {
				events.push([
					"status",
					change.status,
					"status <> ?",
					[change.status]
				]);
				field("status", change.status);
			}
			if (change.hidden !== void 0) {
				events.push([
					change.hidden ? "hidden" : "unhidden",
					null,
					"hidden <> ?",
					[change.hidden]
				]);
				field("hidden", change.hidden);
			}
			const edits = ["title", "details"].filter((key) => change[key] !== void 0);
			if (edits.length) {
				events.push([
					"edited",
					null,
					edits.map((key) => `${key} <> ?`).join(" OR "),
					edits.map((key) => change[key])
				]);
				for (const key of edits) field(key, change[key]);
			}
			const locked = change.commentsLocked;
			if (locked !== void 0) events.push([
				locked ? "comments_locked" : "comments_unlocked",
				null,
				"comments_locked <> ?",
				[locked]
			]);
			if (!events.length) return getPost(pool, id, actorId, true);
			return await transaction(async (db) => {
				if (!(await query(db, "SELECT 1 FROM posts WHERE id = ? FOR UPDATE", [id])).length) return false;
				for (const [kind, status, differ, values] of events) await query(db, `INSERT INTO moderation_events (post_id, actor_id, kind, status, created_at)
             SELECT id, ?::bigint, ?::text, ?::text, ?::bigint FROM posts WHERE id = ? AND (${differ})`, [
					actorId,
					kind,
					status,
					now,
					id,
					...values
				]);
				if (sets.length) await query(db, `UPDATE posts SET ${sets.join(", ")}, updated_at = CASE WHEN ${differs.join(" OR ")} THEN ?::bigint ELSE updated_at END
             WHERE id = ?`, [
					...setValues,
					...differValues,
					now,
					id
				]);
				if (locked !== void 0) await query(db, "UPDATE posts SET comments_locked = ? WHERE id = ?", [locked, id]);
				return true;
			}) ? getPost(pool, id, actorId, true) : null;
		},
		async upsertUser(user, now) {
			const row = await first(UPSERT_USER, [
				user.hostUserId,
				user.displayName,
				now,
				now
			]);
			if (!row) throw new Error("user upsert returned no row");
			return row.id;
		},
		createPost: (authorId, input, now) => createPost(authorId, input, now),
		appDetails: postgresAppDetails(pool, transaction, createPost),
		erasure: postgresErasure(pool, query, transaction),
		async setVote(postId, userId, voted, now) {
			if (!await first("SELECT 1 FROM posts WHERE id = ? AND NOT hidden", [postId])) return null;
			return {
				voted,
				voteCount: await transaction(async (db) => {
					if (voted) await query(db, "INSERT INTO votes (post_id, user_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING", [
						postId,
						userId,
						now
					]);
					else await query(db, "DELETE FROM votes WHERE post_id = ? AND user_id = ?", [postId, userId]);
					const [row] = await query(db, "SELECT vote_count FROM posts WHERE id = ?", [postId]);
					return row?.vote_count ?? 0;
				})
			};
		},
		async useHandoff(tokenId, expiresAt) {
			return (await pool.query("INSERT INTO handoff_tokens (jti, expires_at) VALUES ($1, $2) ON CONFLICT DO NOTHING", [tokenId, expiresAt])).rowCount === 1;
		},
		async createSession(session, now) {
			await query(pool, "INSERT INTO sessions (id_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)", [
				session.idHash,
				session.userId,
				now,
				session.expiresAt
			]);
		},
		async findSession(idHash, now) {
			const row = await first(`SELECT s.user_id, s.created_at, s.expires_at, u.host_user_id, u.display_name
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.id_hash = ? AND s.expires_at > ?`, [idHash, now]);
			return row ? {
				userId: row.user_id,
				hostUserId: row.host_user_id,
				displayName: row.display_name,
				expiresAt: row.expires_at,
				createdAt: row.created_at
			} : null;
		},
		async extendSession(idHash, expiresAt) {
			await query(pool, "UPDATE sessions SET expires_at = ? WHERE id_hash = ?", [expiresAt, idHash]);
		},
		async deleteSession(idHash) {
			await query(pool, "DELETE FROM sessions WHERE id_hash = ?", [idHash]);
		},
		async countRequest(key, windowStart, expiresAt) {
			return (await first(`INSERT INTO rate_limits (key, window_start, count, expires_at) VALUES (?, ?, 1, ?)
         ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limits.count + 1
         RETURNING count`, [
				key,
				windowStart,
				expiresAt
			]))?.count ?? 0;
		},
		async pruneExpired(now) {
			await Promise.all([
				"DELETE FROM handoff_tokens WHERE jti IN (SELECT jti FROM handoff_tokens WHERE expires_at < ? LIMIT 100)",
				"DELETE FROM sessions WHERE id_hash IN (SELECT id_hash FROM sessions WHERE expires_at < ? LIMIT 100)",
				`DELETE FROM rate_limits WHERE (key, window_start) IN
           (SELECT key, window_start FROM rate_limits WHERE expires_at < ? LIMIT 100)`,
				`DELETE FROM erased_people WHERE person_hash IN
           (SELECT person_hash FROM erased_people WHERE expires_at < ? LIMIT 100)`
			].map((sql) => query(pool, sql, [now])));
		},
		comments: {
			async list(postId, { cursor, limit, includeHidden }) {
				const after = cursor === null ? null : decodeCommentCursor(cursor);
				const [listed, counted] = await Promise.all([pool.query(numbered(commentListSql(includeHidden, after !== null)), [
					postId,
					...after ?? [],
					limit + 1
				]), pool.query(numbered(COMMENT_COUNT_SQL), [postId])]);
				const [count] = rows(counted);
				return commentPage(rows(listed), limit, count?.n ?? 0);
			},
			async events(postId, options) {
				return rows(await pool.query(numbered(timelineEventsSql(options.includeAdminOnly)), timelineEventsParams(postId, options))).map(timelineEvent);
			},
			async postState(postId) {
				const row = await first("SELECT author_id, hidden, comments_locked FROM posts WHERE id = ?", [postId]);
				return row ? postState(row) : null;
			},
			find: (id) => findComment(id),
			async add(postId, authorId, body, now) {
				const row = await first(`INSERT INTO comments (post_id, author_id, body, created_at)
           SELECT id, ?::bigint, ?::text, ?::bigint FROM posts WHERE id = ? AND NOT hidden AND NOT comments_locked
           RETURNING id`, [
					authorId,
					body,
					now,
					postId
				]);
				return row ? findComment(row.id) : null;
			},
			async delete(id, authorId) {
				return (await query(pool, "DELETE FROM comments WHERE id = ? AND author_id = ? RETURNING id", [id, authorId])).length === 1;
			},
			async setHidden(id, hidden, actorId, now) {
				const changed = await transaction(async (db) => {
					const [row] = await query(db, "SELECT hidden_at IS NOT NULL AS hidden FROM comments WHERE id = ? FOR UPDATE", [id]);
					if (!row || row.hidden === 1 === hidden) return false;
					await query(db, `INSERT INTO moderation_events (post_id, actor_id, kind, status, comment_id, created_at)
             SELECT post_id, ?::bigint, ?::text, NULL, id, ?::bigint FROM comments WHERE id = ?`, [
						actorId,
						hidden ? "comment_hidden" : "comment_unhidden",
						now,
						id
					]);
					await query(db, hidden ? "UPDATE comments SET hidden_at = ?, hidden_by = ? WHERE id = ?" : "UPDATE comments SET hidden_at = NULL, hidden_by = NULL WHERE id = ?", hidden ? [
						now,
						actorId,
						id
					] : [id]);
					return true;
				});
				const comment = await findComment(id);
				return comment ? {
					comment,
					changed
				} : null;
			}
		},
		images: {
			async add(image, now) {
				await query(pool, "INSERT INTO post_images (id, uploader_id, type, size, width, height, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", [
					image.id,
					image.uploaderId,
					image.type,
					image.size,
					image.width,
					image.height,
					now
				]);
			},
			async find(id) {
				const row = await first(`SELECT i.id, i.type, i.size, i.post_id, p.hidden, (i.removed_at IS NOT NULL OR i.deleted_at IS NOT NULL) AS removed,
             u.host_user_id AS removed_by_host_id, u.display_name AS removed_by_name
           FROM post_images i LEFT JOIN posts p ON p.id = i.post_id LEFT JOIN users u ON u.id = i.removed_by
           WHERE i.id = ?`, [id]);
				return row ? imageRecord(row) : null;
			},
			async remove(postId, imageId, actorId, now) {
				return (await query(pool, `UPDATE post_images SET removed_at = ?, removed_by = ?
           WHERE id = ? AND post_id = ? AND removed_at IS NULL AND deleted_at IS NULL RETURNING id`, [
					now,
					actorId,
					imageId,
					postId
				])).length ? getPost(pool, postId, actorId, true) : null;
			},
			async restore(postId, imageId, actorId, now) {
				return (await query(pool, `UPDATE post_images SET removed_at = NULL, removed_by = NULL
           WHERE id = ? AND post_id = ? AND removed_at > ? AND claimed_at IS NULL AND deleted_at IS NULL RETURNING id`, [
					imageId,
					postId,
					now - 2e4
				])).length ? getPost(pool, postId, actorId, true) : null;
			},
			async claimFiles(now) {
				const due = claimable(now);
				return (await query(pool, `UPDATE post_images SET claimed_at = ?
           WHERE id IN (SELECT id FROM post_images WHERE ${due.sql} LIMIT 20 FOR UPDATE SKIP LOCKED) AND ${due.sql}
           RETURNING id`, [
					now,
					...due.params,
					...due.params
				])).map((row) => row.id);
			},
			async forgetFiles(ids, now) {
				if (!ids.length) return;
				await transaction(async (db) => {
					await query(db, "DELETE FROM post_images WHERE id = ANY(?::text[]) AND post_id IS NULL", [ids]);
					await query(db, "UPDATE post_images SET deleted_at = ? WHERE id = ANY(?::text[]) AND post_id IS NOT NULL", [now, ids]);
				});
			}
		}
	};
}
/** `?` placeholders as Postgres's `$1`, `$2`…, so the SQL reads like the SQLite adapter's. */
const numbered = (sql) => {
	let n = 0;
	return sql.replace(/\?/g, () => `$${++n}`);
};
/** Rows with bigints (ids, times, counts) as numbers and booleans as 0 or 1, as SQLite returns them. */
function rows(result) {
	const convert = result.fields.filter((field) => field.dataTypeID === INT8 || field.dataTypeID === BOOL);
	if (convert.length) for (const row of result.rows) for (const { name, dataTypeID } of convert) {
		const value = row[name];
		if (value !== null) row[name] = dataTypeID === INT8 ? Number(value) : value ? 1 : 0;
	}
	return result.rows;
}
const votedColumn = (viewerId) => viewerId === null ? "" : ", EXISTS (SELECT 1 FROM votes v WHERE v.post_id = p.id AND v.user_id = ?) AS voted";
const latestEvent = (kinds) => `(SELECT json_build_object('kind', e.kind, 'status', e.status, 'display_name', a.display_name, 'created_at', e.created_at)::text
    FROM moderation_events e JOIN users a ON a.id = e.actor_id
    WHERE e.post_id = p.id AND e.kind IN (${kinds}) ORDER BY e.id DESC LIMIT 1)`;
const moderationColumns = (moderation) => moderation ? `, p.hidden, ${latestEvent("'status'")} AS last_status, ${latestEvent("'hidden', 'unhidden'")} AS last_visibility` : "";
/** Lower case for A to Z only, as SQLite's LIKE ignores case. */
const foldAz = (text) => text.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
async function listPosts(pool, query) {
	const { viewerId, limit, sort } = query;
	const cursor = query.cursor === null ? null : decodeCursor(sort, query.cursor);
	const trending = sort === "trending";
	const windowEnd = trending && cursor ? cursor[4] : query.now;
	const keys = trending ? [
		"p.recent",
		"p.vote_count",
		"p.created_at",
		"p.id"
	] : [sort === "top" ? "p.vote_count" : "p.created_at", "p.id"];
	const where = [query.hidden ? "p.hidden" : "NOT p.hidden"];
	const params = [];
	if (query.status) {
		where.push("p.status = ?");
		params.push(query.status);
	}
	const words = queryWords(query.query);
	if (words.length) {
		const fold = (column) => `strpos(translate(${column}, ${AZ}, ${az}), w) > 0`;
		where.push(`NOT EXISTS (SELECT 1 FROM unnest(?::text[]) w WHERE NOT (${fold("p.title")} OR ${fold("p.details")}))`);
		params.push(words.map(foldAz));
	}
	if (cursor) {
		where.push(`(${keys.join(", ")}) < (${keys.map(() => "?").join(", ")})`);
		params.push(...cursor.slice(0, keys.length));
	}
	const source = trending ? `(SELECT posts.*, (SELECT COUNT(*) FROM votes v WHERE v.post_id = posts.id AND v.created_at > ? AND v.created_at <= ?) AS recent FROM posts)` : "posts";
	const sourceParams = trending ? [windowEnd - TRENDING_WINDOW, windowEnd] : [];
	const list = pool.query(numbered(`SELECT p.id, p.title, p.details, p.status, p.vote_count, u.display_name, p.created_at, p.updated_at${trending ? ", p.recent" : ""}${imageCountColumn}${commentColumns}${votedColumn(viewerId)}${moderationColumns(query.moderation ?? false)}
       FROM ${source} p JOIN users u ON u.id = p.author_id
       WHERE ${where.join(" AND ")}
       ORDER BY ${keys.map((key) => `${key} DESC`).join(", ")}
       LIMIT ?`), [
		...viewerId === null ? [] : [viewerId],
		...sourceParams,
		...params,
		limit + 1
	]);
	const counts = pool.query("SELECT hidden, status, COUNT(*) AS count FROM posts GROUP BY hidden, status");
	const [listed, counted] = await Promise.all([list, counts]);
	return postPage(query, rows(listed), rows(counted), windowEnd);
}
async function getPost(pool, id, viewerId, includeHidden) {
	const select = pool.query(numbered(`SELECT p.id, p.title, p.details, p.status, p.vote_count, u.display_name, p.created_at, p.updated_at${imageCountColumn}${commentColumns}${votedColumn(viewerId)}${moderationColumns(includeHidden)}
       FROM posts p JOIN users u ON u.id = p.author_id
       WHERE p.id = ?${includeHidden ? "" : " AND NOT p.hidden"}`), [...viewerId === null ? [] : [viewerId], id]);
	const images = pool.query(numbered(IMAGES_SQL), [id]);
	if (!includeHidden) {
		const [selected, imageRows] = await Promise.all([select, images]);
		const [row] = rows(selected);
		return row ? detail(row, imageRows.rows) : null;
	}
	const events = pool.query(numbered(EVENTS_SQL), [id]);
	const imageEvents = pool.query(numbered(IMAGE_EVENTS_SQL), [id]);
	const [selected, imageRows, eventRows, imageEventRows] = await Promise.all([
		select,
		images,
		events,
		imageEvents
	]);
	const [row] = rows(selected);
	if (!row) return null;
	return {
		...detail(row, imageRows.rows),
		history: history(rows(eventRows), rows(imageEventRows))
	};
}
export { IMAGE_DELETE_AFTER, IMAGE_UNDO_WINDOW, IMAGE_UPLOAD_TTL, InvalidCursor, InvalidHandoff, InvalidImages, PUBLIC_EVENT_KINDS, SignInUnavailable, TIMELINE_EVENTS_MAX, TRENDING_WINDOW, createHandler, createWorker, d1Database, jwtAuth, libsqlDatabase, postgresDatabase, r2Storage };
