// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
// Erasing one person, for the host's server only (`erasePerson` in cherami/host): never a signed-in
// person or a board admin, whose cookie this route doesn't read.
import type { Context, Hono } from "hono";
import { ERASE_PATH } from "../host/erase";
import { limited, noStore, type AppEnv } from "./app-request";
import { InvalidHandoff, SignInUnavailable, type Erasure, type VerifiedUser } from "./auth";
import type { Board } from "./board";
import { readCappedJson } from "./feedback-drafts";
import { CLOCK_SKEW, MAX_TOKEN_LIFETIME, normalizeDisplayName } from "./handoff";
import { sha256 } from "./session";

/** Whom a sign-in credential names, as the hash an erase leaves behind, and when it was issued (ms). */
export interface IssuedCredential {
  personHash: string;
  issuedAt: number;
}

export interface ErasedPerson {
  hostUserId: string;
  /** `personHash` of the same ID. It also ends the keys of the rate limits counted by it. */
  personHash: string;
  /** Credentials issued up to this time (ms) are refused, until `expiresAt`. */
  erasedAt: number;
  expiresAt: number;
  /** The name shown in place of theirs on the moderation records they made. */
  actorName: string;
}

/**
 * Erasing a person. Optional: an adapter without it works on every board, and the erase route then
 * answers that it isn't supported. The built-in adapters have it.
 */
export interface ErasureRecords {
  /**
   * Deletes a person in one transaction: their user, sessions, posts (with every vote, comment,
   * image, private detail and record on them), votes, comments, uploads, staged drafts and rate
   * limits. Moderation they did on other people's posts and comments stays, moved to one shared
   * user with an empty host user ID, named `actorName`. Remembers `personHash` and `erasedAt` until
   * `expiresAt` (`pruneExpired` then deletes it), and the deleted images' files for `files`.
   * Repeating it, or erasing someone the board doesn't know, changes nothing else. A deleted
   * person's or post's id is never given to a new one.
   */
  erase(person: ErasedPerson): Promise<void>;
  /**
   * `upsertUser` for a verified sign-in, or null, writing nothing, when the person was erased at or
   * after `credential.issuedAt`. Atomic with `erase`.
   */
  signIn(user: VerifiedUser, credential: IssuedCredential, now: number): Promise<number | null>;
  /** Up to 1,000 erased image files still to delete from file storage. */
  files(): Promise<string[]>;
  /** Forgets files once they're deleted. */
  forgetFiles(ids: string[]): Promise<void>;
}

/** The hash an erase leaves of a host user ID, for this board only. */
export const personHash = (board: Board, hostUserId: string) => sha256(`${board.config.url} ${hostUserId}`);

export function eraseRoutes(app: Hono<AppEnv>, pruneAfterWrite: (c: Context<AppEnv>) => void) {
  app.post(ERASE_PATH, async (c) => {
    const board = c.get("board");
    const { auth, config, db, storage } = board;
    const { erasure } = db;
    // OpenID Connect boards have no key of the host's to check a request with.
    if (!auth?.verifyErase) return c.json({ error: "erase_needs_signed_handoff" }, 501, noStore);
    if (!erasure) return c.json({ error: "erase_not_supported_by_database" }, 501, noStore);
    if (c.env.clientIp) {
      const tooMany = await limited(c, "erase", await sha256(`cherami ${c.env.clientIp}`));
      if (tooMany) return tooMany;
    }
    const refuse = (why: string) => {
      console.warn("cherami: rejected erase token:", why);
      return c.json({ error: "invalid_erase_token" }, 401, noStore);
    };
    const body = (await readCappedJson(c, 8192)) as { token?: unknown } | undefined;
    if (typeof body?.token !== "string" || !body.token) return refuse("missing");
    const now = Date.now();
    let request: Erasure;
    try {
      request = await auth.verifyErase(body.token, now);
    } catch (error) {
      if (error instanceof InvalidHandoff) return refuse(error.message);
      if (!(error instanceof SignInUnavailable)) throw error;
      console.error("cherami: sign-in unavailable", error.cause);
      return c.json({ error: "sign_in_unavailable" }, 503, noStore);
    }
    const { hostUserId, tokenId } = request;
    if (!hostUserId || hostUserId.includes("\0") || tokenId.includes("\0")) return refuse("an ID is empty or has NUL");

    try {
      if (db.oidc && !(await db.oidc.claimLegacy())) {
        return c.json({ error: "board_storage_unavailable" }, 503, noStore);
      }
      if (!(await db.useHandoff(tokenId, request.expiresAt))) return refuse("already used");
      // Sign-in tokens carry the host's clock, so when it runs ahead, its time for this request counts.
      const erasedAt = Math.max(now, request.issuedAt);
      await erasure.erase({
        hostUserId,
        personHash: await personHash(board, hostUserId),
        erasedAt,
        expiresAt: erasedAt + (MAX_TOKEN_LIFETIME + CLOCK_SKEW) * 1000,
        actorName: normalizeDisplayName(config.labels.adminBadge) || "Admin",
      });
      // Every file still waiting, so a retry also finishes what an earlier call left.
      for (let ids = await erasure.files(); ids.length; ids = await erasure.files()) {
        if (!storage) throw new Error("the board has no file storage to delete images from");
        await storage.delete(ids);
        await erasure.forgetFiles(ids);
      }
    } catch (error) {
      // Only the message: a database error's other fields can hold the person's ID.
      console.error("cherami: erase didn't finish:", error instanceof Error ? error.message : "unknown error");
      return c.json({ error: "erase_incomplete" }, 503, noStore);
    }
    pruneAfterWrite(c);
    return c.json({ erased: true }, 200, noStore);
  });

  app.all(ERASE_PATH, (c) => c.json({ error: "not found" }, 404, noStore));
}
