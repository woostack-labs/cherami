// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import type { Context, Hono } from "hono";
import { denied, limited, noStore, readJson, type AppEnv } from "./app-request";
import { InvalidImages } from "./database";
import { appDetailsOf, matchesDraft, readCappedJson } from "./feedback-drafts";
import { parseAppDetails, type AppDetail } from "../host/app-details";
import { parsePostInput, type PostDetail } from "./posts";

export function postCreateRoutes(app: Hono<AppEnv>, onCreated: (c: Context<AppEnv>, post: PostDetail) => void) {
  app.post("/api/posts", async (c) => {
    const refused = denied(c, "post");
    if (refused) return refused;
    return create(c, await readJson(c));
  });

  app.post("/api/feedback-drafts/post", async (c) => {
    const board = c.get("board");
    const details = appDetailsOf(board);
    if (!details) return c.json({ error: "app_details_disabled" }, 404);
    const refused = denied(c, "post");
    if (refused) return refused;
    // Covers the public 5,000-code-point details limit even when JSON uses surrogate escapes.
    const body = (await readCappedJson(c, 72 * 1024)) as
      | {
          binding?: unknown;
          includeAppDetails?: unknown;
          fields?: unknown;
          post?: unknown;
        }
      | undefined;
    if (typeof body?.binding !== "string") return c.json({ error: "invalid_app_details" }, 400);
    let fields: AppDetail[] | undefined;
    if (body?.includeAppDetails === true) {
      const parsed = parseAppDetails(body.fields);
      if (!parsed?.length) return c.json({ error: "invalid_app_details" }, 400);
      fields = parsed;
    } else if (body?.includeAppDetails !== false || body.fields !== undefined) {
      return c.json({ error: "invalid_app_details" }, 400);
    }
    return create(c, body.post, { fields, binding: body.binding });
  });

  async function create(
    c: Context<AppEnv>,
    body: unknown,
    draft?: { fields: AppDetail[] | undefined; binding: string },
  ) {
    const refused = denied(c, "post");
    if (refused) return refused;
    const viewer = c.get("viewer");
    if (viewer.kind !== "user") return c.json({ error: "sign_in_required" }, 401, noStore);
    const input = parsePostInput(body);
    if (!input.ok) return c.json({ error: "invalid", fields: input.errors }, 400, noStore);
    const board = c.get("board");
    const { config, db } = board;
    const badImages = c.json({ error: "invalid", fields: [{ field: "images", error: "invalid" }] }, 400, noStore);
    // Images attach only while uploads are on.
    if (input.value.images && (!config.images || !db.images)) return badImages;
    const tooMany = await limited(c, "post", String(viewer.userId));
    if (tooMany) return tooMany;
    if (draft) {
      // Missing schema is a definite, pre-write refusal, not a successful plain post.
      if (draft.fields) await db.appDetails!.check();
      if (!(await matchesDraft(board, viewer, draft.binding))) {
        return c.json({ error: "draft_session_changed" }, 403);
      }
    }
    let post;
    try {
      const now = Date.now();
      post = draft?.fields
        ? await db.appDetails!.createPost(viewer.userId, input.value, now, draft.fields)
        : await db.createPost(viewer.userId, input.value, now);
    } catch (error) {
      if (error instanceof InvalidImages) return badImages;
      if (draft) return c.json({ error: "post_outcome_unknown" }, 503);
      throw error;
    }
    onCreated(c, post);
    return c.json({ post }, 201, noStore);
  }
}
