// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import type { Context, Hono } from "hono";
import { limited, noStore, readJson, type AppEnv } from "./app-request";
import { InvalidHandoff, SignInUnavailable, type Launch } from "./auth";
import { personHash } from "./erasure";
import { appDetailsOf, draftBinding, readCappedJson, type DraftPickup } from "./feedback-drafts";
import { parseAppDetails } from "../host/app-details";
import { publicViewer } from "./identity";
import { withoutNul } from "./posts";
import { clearedSessionCookie, readSessionToken, sessionCookie, sha256, startSession } from "./session";

export function sessionRoutes(app: Hono<AppEnv>, pruneAfterWrite: (c: Context<AppEnv>) => void) {
  // Session: who is signed in, the token exchange, and sign-out.

  app.get("/api/session", (c) => c.json({ viewer: publicViewer(c.get("viewer"), c.get("board")) }, 200, noStore));

  app.post("/api/session", async (c) => {
    const { auth } = c.get("board");
    if (!auth) return c.json({ error: "sign_in_not_configured" }, 404, noStore);
    // The token, and the state of the sign-in this tab started (from the return URL).
    const body = (await readJson(c)) as { token?: unknown; state?: unknown } | undefined;
    const state = body?.state;
    if (typeof state !== "string" || state.length === 0 || state.length > 255) {
      return c.json({ error: "state required" }, 400, noStore);
    }
    return signInWith(c, body?.token, "handoff", async (token, now) => {
      const handoff = await auth.verifyHandoff(token, now);
      // A token answers one sign-in: the one this tab started, and nobody else's (login CSRF).
      if (handoff.state !== state) throw new InvalidHandoff("it answers a different sign-in");
      return handoff;
    });
  });

  // A launch link (`createLaunchUrl` in cherami/host): an app opens the board already signed in.
  // No tab started it, so there's no state to match; the token is its own kind, lives at most 60
  // seconds and works once, and the page shows who it signed in (the trade-off in the docs).
  app.post("/api/session/launch", async (c) => {
    const { auth, config } = c.get("board");
    if (!auth) return c.json({ error: "sign_in_not_configured" }, 404, noStore);
    const body = (await (config.appDetails ? readCappedJson(c, 10_240) : readJson(c))) as
      | { token?: unknown }
      | undefined;
    return signInWith(c, body?.token, "launch", async (token, now) => {
      if (!auth.verifyLaunch) throw new InvalidHandoff("this board's auth adapter doesn't accept launch tokens");
      return auth.verifyLaunch(token, now);
    });
  });

  /**
   * Exchanges a verified token for a session: what the handoff and the launch sign-ins share.
   * `verify` answers the token's user and ID, or why it's refused.
   */
  async function signInWith(
    c: Context<AppEnv>,
    token: unknown,
    kind: "handoff" | "launch",
    verify: (token: string, now: number) => Promise<Launch>,
  ) {
    const board = c.get("board");
    const { db, auth, config } = board;
    const privateLaunch = config.appDetails && kind === "launch";
    if (typeof token !== "string" || token.length === 0 || token.length > 8192) {
      return c.json({ error: "token required" }, 400, noStore);
    }
    const ip = c.env.clientIp ?? "unknown";
    const tooMany = await limited(c, "exchange", await sha256(`cherami ${ip}`));
    if (tooMany) return tooMany;

    const refuse = (why: string) => {
      if (privateLaunch) console.warn("cherami: rejected launch token");
      else
        console.warn(kind === "handoff" ? "cherami: rejected handoff token:" : "cherami: rejected launch token:", why);
      return c.json({ error: "sign_in_again" }, 401, noStore);
    };
    const now = Date.now();
    let verified;
    try {
      verified = await verify(token, now);
    } catch (error) {
      if (error instanceof SignInUnavailable) {
        if (privateLaunch) console.error("cherami: sign-in unavailable");
        else console.error("cherami: sign-in unavailable", error.cause);
        return c.json({ error: "sign_in_unavailable" }, 503, noStore);
      }
      if (error instanceof InvalidHandoff) return refuse(error.message);
      throw error;
    }

    // IDs are stored and matched exactly, and Postgres can't store NUL (U+0000), so an ID with
    // one is refused on every database. A display name just loses it, as typed text does.
    if (verified.tokenId.includes("\0") || verified.user.hostUserId.includes("\0")) {
      return refuse("an ID has a NUL character");
    }
    if (!verified.user.hostUserId) return refuse("the user ID is empty");
    const user = { ...verified.user, displayName: withoutNul(verified.user.displayName) };

    // The first legacy identity write permanently reserves this store against fresh-board OIDC.
    if (db.oidc && !(await db.oidc.claimLegacy())) {
      return c.json({ error: "sign_in_unavailable" }, 503, noStore);
    }
    // Each token works once: its ID is kept until the token would have expired anyway. Handoff and
    // launch tokens share the one store of used IDs; their kinds are told apart by `typ`.
    if (!(await db.useHandoff(verified.tokenId, verified.expiresAt))) return refuse("already used");

    // Only the host user ID and display name are stored; the name is refreshed on every sign-in.
    const userId = db.erasure
      ? await db.erasure.signIn(
          user,
          { personHash: await personHash(board, user.hostUserId), issuedAt: verified.issuedAt ?? 0 },
          now,
        )
      : await db.upsertUser(user, now);
    if (userId === null) return refuse("it was issued before the person was erased");
    const previous = readSessionToken(c.req.raw, c.get("board").config.basePath);
    if (previous) await db.deleteSession(await sha256(previous));
    const session = await startSession(db, userId, now);
    let draft: DraftPickup | undefined;
    if (privateLaunch && config.url && verified.draftExpiresAt !== undefined) {
      const appDetails = appDetailsOf(board);
      const binding = await draftBinding(session.idHash);
      draft = { fields: [], binding, unavailable: true };
      const pickupTime = Date.now();
      if (appDetails && pickupTime < verified.draftExpiresAt) {
        try {
          const fields = parseAppDetails(
            await appDetails.claim(
              { boardUrl: config.url, launchId: verified.tokenId, subject: user.hostUserId },
              pickupTime,
            ),
          );
          if (fields && Date.now() < verified.draftExpiresAt) draft = { fields, binding };
        } catch {
          console.error("cherami: app details pickup failed");
        }
      }
    }
    pruneAfterWrite(c);

    return c.json(
      {
        viewer: { displayName: user.displayName, admin: auth!.isAdmin(verified.user) },
        ...(draft ? { draft } : {}),
      },
      200,
      {
        ...noStore,
        "set-cookie": sessionCookie(session.token, session.expiresAt, now, config.basePath),
      },
    );
  }

  app.delete("/api/session", async (c) => {
    const viewer = c.get("viewer");
    const board = c.get("board");
    if (viewer.kind === "user") await board.db.deleteSession(viewer.sessionHash);
    return c.json({ viewer: null }, 200, {
      ...noStore,
      "set-cookie": clearedSessionCookie(board.config.basePath, await board.oidc?.cookieTag()),
    });
  });
}
