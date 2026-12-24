// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import type { CommentsSetting } from "../config/types";
import type { Board } from "./board";
import type { VerifiedUser } from "./auth";
import { oidcSubject } from "./oidc";
import type { CommentPostState } from "./database";
import { readSessionToken, resumeSession, SESSION_TTL, sessionCookie } from "./session";

/**
 * The one place for request identity and permission checks. A visitor is anonymous unless their
 * session cookie names a live session, which the board starts only for a user its auth adapter
 * verified. Whether they are an admin is the auth adapter's answer. Routes never inspect
 * cookies, tokens or roles themselves: they ask `can`, and admin actions (#3) do the same.
 */
export type Viewer =
  | { kind: "anonymous" }
  | {
      kind: "user";
      userId: number;
      hostUserId: string;
      displayName: string;
      admin: boolean;
      /** The session's stored hash, for sign-out. */
      sessionHash: string;
    };

export type Action = "read" | "post" | "vote" | "admin";

/** What `can(viewer, "comment", …)` needs: the board's setting and the post's author and state. */
export interface CommentTarget {
  setting: CommentsSetting | undefined;
  post: CommentPostState;
}

export interface Identity {
  viewer: Viewer;
  /** A Set-Cookie value when the session was renewed on this request. */
  renewedCookie: string | null;
}

const ANONYMOUS: Identity = { viewer: { kind: "anonymous" }, renewedCookie: null };

export async function getViewer(request: Request, board: Board, now = Date.now(), renew = true): Promise<Identity> {
  const { basePath } = board.config;
  const tag = board.oidc ? await board.oidc.cookieTag() : undefined;
  const token = readSessionToken(request, basePath, tag);
  if (!token || (!board.auth && !board.oidc)) return ANONYMOUS;
  // An OpenID Connect session never renews, so the provider is asked again 30 days after sign-in.
  const session = await resumeSession(board.db, token, now, renew && !board.oidc, (stored) => {
    if (!board.oidc) return true;
    // v0.10.0 and earlier did renew them: one of those also ends 30 days after its sign-in.
    if (stored.createdAt !== undefined && stored.createdAt + SESSION_TTL <= now) return false;
    const { config } = board.oidc;
    const sub = oidcSubject(config, stored.hostUserId);
    return sub !== null && (config.mode !== "standalone" || config.approvedSubjects.includes(sub));
  });
  if (!session) return ANONYMOUS;
  const user = { hostUserId: session.hostUserId, displayName: session.displayName };
  return {
    viewer: {
      kind: "user",
      userId: session.userId,
      ...user,
      admin: viewerIsAdmin(board, user),
      sessionHash: session.idHash,
    },
    renewedCookie: session.renewedUntil ? sessionCookie(token, session.renewedUntil, now, basePath, tag) : null,
  };
}

export function viewerIsAdmin(board: Board, user: VerifiedUser): boolean {
  if (!board.oidc) return board.auth?.isAdmin(user) ?? false;
  const sub = oidcSubject(board.oidc.config, user.hostUserId);
  return sub !== null && (board.oidc.config.adminSubjects?.includes(sub) ?? false);
}

/**
 * Whether the viewer may do something. `comment` (add a comment to a post) also needs the board's
 * setting and the post: nobody comments when comments are off or on a hidden or locked post;
 * otherwise `"signed-in"` lets anyone signed in, `"authors"` the post's author and admins, and
 * `"admins"` admins only. `delete_comment` needs the comment's author: only they may delete it.
 */
export function can(viewer: Viewer, action: Action): boolean;
export function can(viewer: Viewer, action: "comment", target: CommentTarget): boolean;
export function can(viewer: Viewer, action: "delete_comment", comment: { authorId: number }): boolean;
export function can(viewer: Viewer, action: Action | "comment" | "delete_comment", target?: unknown): boolean {
  switch (action) {
    case "comment": {
      const { setting, post } = target as CommentTarget;
      if (!setting || viewer.kind !== "user" || post.hidden || post.locked) return false;
      if (setting === "signed-in") return true;
      if (setting === "authors") return viewer.admin || viewer.userId === post.authorId;
      return viewer.admin;
    }
    case "delete_comment":
      return viewer.kind === "user" && viewer.userId === (target as { authorId: number }).authorId;
    case "read":
      return true;
    case "post":
    case "vote":
      return viewer.kind === "user";
    case "admin":
      return viewer.kind === "user" && viewer.admin;
  }
}

/** What the browser may know about the viewer. `id` is only on OpenID Connect boards, for text they hadn't sent. */
export const publicViewer = (viewer: Viewer, board: Board) =>
  viewer.kind === "user"
    ? { ...(board.oidc ? { id: viewer.userId } : {}), displayName: viewer.displayName, admin: viewer.admin }
    : null;
