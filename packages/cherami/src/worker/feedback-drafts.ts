// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import type { Context, Hono } from "hono";
import {
  DRAFT_REGISTRATION_MAX_BYTES,
  DRAFT_REGISTRATION_PATH,
  parseAppDetails,
  type AppDetail,
} from "../host/app-details";
import { denied, limited, readAtMost, type AppEnv } from "./app-request";
import { InvalidHandoff } from "./auth";
import type { Board } from "./board";
import { personHash } from "./erasure";
import type { Viewer } from "./identity";
import { sha256 } from "./session";

export const PRIVATE_NO_STORE = { "cache-control": "private, no-store" };

export function privatePath(path: string) {
  return /(?:\/api\/(?:feedback-drafts\/(?:check|post)|admin\/posts\/[^/]+\/app-details)|\/feedback-drafts\/register|\/api\/session\/launch)\/?$/.test(
    path,
  );
}

export const appDetailsOf = (board: Board) => (board.config.appDetails ? board.db.appDetails : undefined);

export async function pruneAppDetails(board: Board, now: number) {
  try {
    await appDetailsOf(board)?.prune(now);
  } catch {
    console.error("cherami: private app details cleanup failed");
  }
}

export const draftBinding = (sessionHash: string) => sha256(`cherami draft session:${sessionHash}`);

export async function matchesDraft(board: Board, viewer: Viewer, binding: unknown) {
  if (viewer.kind !== "user" || typeof binding !== "string" || !/^[0-9a-f]{64}$/.test(binding)) return false;
  if (binding !== (await draftBinding(viewer.sessionHash))) return false;
  return Boolean(await board.db.findSession(viewer.sessionHash, Date.now()));
}

export async function readCappedJson(c: Context<AppEnv>, max: number): Promise<unknown> {
  if (Number(c.req.header("content-length") ?? 0) > max) return undefined;
  const bytes = await readAtMost(c.req.raw, max);
  if (!bytes) return undefined;
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return undefined;
  }
}

export type DraftPickup = { fields: AppDetail[]; binding: string; unavailable?: true };

export function feedbackDraftRoutes(app: Hono<AppEnv>) {
  // A host's server registers with a separate signed credential, never with a browser cookie.
  app.post(DRAFT_REGISTRATION_PATH, async (c) => {
    const board = c.get("board");
    const details = appDetailsOf(board);
    const auth = board.auth;
    if (!details || !auth?.verifyDraftRegistration) return c.json({ error: "app_details_disabled" }, 404);
    // The public address must use TLS; an in-process handler or a TLS terminator can pass the
    // request to the board over a different transport.
    if (!board.config.url?.startsWith("https://")) {
      return c.json({ error: "https_required" }, 400);
    }
    const type = c.req.header("content-type")?.split(";")[0]?.trim().toLowerCase();
    if (type !== "application/json") return c.json({ error: "send JSON" }, 415);
    if (c.env.clientIp) {
      const limitedIp = await limited(c, "draftRegistration", await sha256(`cherami ${c.env.clientIp}`));
      if (limitedIp) return limitedIp;
    }
    const body = (await readCappedJson(c, DRAFT_REGISTRATION_MAX_BYTES)) as { token?: unknown } | undefined;
    if (typeof body?.token !== "string" || !body.token) return c.json({ error: "invalid_registration" }, 400);
    const now = Date.now();
    let draft;
    try {
      draft = await auth.verifyDraftRegistration(body.token, now);
    } catch (error) {
      if (error instanceof InvalidHandoff) return c.json({ error: "invalid_registration" }, 401);
      return c.json({ error: "app_details_unavailable" }, 503);
    }
    const fields = parseAppDetails(draft.fields);
    if (
      draft.boardUrl !== board.config.url ||
      !fields ||
      typeof draft.subject !== "string" ||
      !draft.subject ||
      draft.subject.length > 255 ||
      draft.subject.includes("\0") ||
      typeof draft.launchId !== "string" ||
      !draft.launchId ||
      draft.launchId.length > 255 ||
      draft.launchId.includes("\0") ||
      !Number.isSafeInteger(draft.expiresAt) ||
      draft.expiresAt > now + 60_000 ||
      draft.expiresAt <= Date.now()
    )
      return c.json({ error: "invalid_registration" }, 401);
    const person = await personHash(board, draft.subject);
    const limitedUser = await limited(c, "draftUser", person);
    if (limitedUser) return limitedUser;
    if (board.db.oidc && !(await board.db.oidc.claimLegacy())) {
      return c.json({ error: "app_details_unavailable" }, 503);
    }
    await details.check();
    await pruneAppDetails(board, Date.now());
    if (
      draft.expiresAt <= Date.now() ||
      !(await details.stage({ ...draft, fields }, { personHash: person, issuedAt: draft.issuedAt ?? 0 }))
    ) {
      return c.json({ error: "registration_unavailable" }, 409);
    }
    return c.body(null, 201);
  });

  // A tab can test equality against its own live session, not recover the marker or the details.
  app.post("/api/feedback-drafts/check", async (c) => {
    const board = c.get("board");
    if (!appDetailsOf(board)) return c.json({ error: "app_details_disabled" }, 404);
    const body = (await readCappedJson(c, 256)) as { binding?: unknown } | undefined;
    const match = await matchesDraft(board, c.get("viewer"), body?.binding);
    return c.json({ match });
  });

  app.get("/api/admin/posts/:id/app-details", async (c) => {
    const refused = denied(c, "admin");
    if (refused) return refused;
    const viewer = c.get("viewer");
    if (viewer.kind !== "user" || viewer.admin !== true) return c.json({ error: "forbidden" }, 403);
    const details = appDetailsOf(c.get("board"));
    if (!details) return c.json({ error: "app_details_disabled" }, 404);
    const raw = c.req.param("id");
    const id = Number(raw);
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(id) || id < 1) return c.json({ error: "not found" }, 404);
    const fields = await details.read(id, viewer.sessionHash, Date.now());
    // A missing, deleted or expired attachment is indistinguishable from a post with none.
    return c.json({ fields: fields === null ? [] : (parseAppDetails(fields) ?? []) });
  });

  app.all(DRAFT_REGISTRATION_PATH, (c) => c.json({ error: "not found" }, 404));
}
