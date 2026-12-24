// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { env } from "cloudflare:test";
import type { AuthAdapter } from "../../src/worker/auth";
import type { Database } from "../../src/worker/database";

// Children before their parents, so a delete never breaks a reference.
const TABLES = [
  "erased_people",
  "erased_files",
  "oidc_transactions",
  "feedback_draft_stage",
  "post_app_details",
  "comments",
  "post_images",
  "moderation_events",
  "votes",
  "posts",
  "sessions",
  "handoff_tokens",
  "rate_limits",
  "users",
];

/** Empties the board's tables, and lets either sign-in mode claim the database again. */
export async function emptyDatabase() {
  await env.DB.batch([
    ...TABLES.map((table) => env.DB.prepare(`DELETE FROM ${table}`)),
    env.DB.prepare("UPDATE cherami_auth_store SET binding = NULL"),
  ]);
}

/** Sets how many requests a limit has counted: sending them all can outlast a test on a slow machine. */
export const setCounted = (limit: string, count: number) =>
  env.DB.prepare("UPDATE rate_limits SET count = ? WHERE key LIKE ?").bind(count, `${limit}:%`).run();

/** A stand-in host's sign-in: whoever the credential names, with "admin" an admin. */
export const auth: AuthAdapter = {
  verifyHandoff: async (credential, now) => ({
    user: { hostUserId: credential, displayName: credential === "admin" ? "Rae T." : "Maya R." },
    tokenId: crypto.randomUUID(),
    expiresAt: now + 60_000,
    state: "s",
  }),
  isAdmin: (user) => user.hostUserId === "admin",
};

/** A database adapter written as a class, so its methods are on its prototype, not own properties. */
export class ClassDatabase implements Database {
  constructor(protected readonly inner: Database) {}

  listPosts(...args: Parameters<Database["listPosts"]>) {
    return this.inner.listPosts(...args);
  }
  getPost(...args: Parameters<Database["getPost"]>) {
    return this.inner.getPost(...args);
  }
  moderatePost(...args: Parameters<Database["moderatePost"]>) {
    return this.inner.moderatePost(...args);
  }
  upsertUser(...args: Parameters<Database["upsertUser"]>) {
    return this.inner.upsertUser(...args);
  }
  createPost(...args: Parameters<Database["createPost"]>) {
    return this.inner.createPost(...args);
  }
  setVote(...args: Parameters<Database["setVote"]>) {
    return this.inner.setVote(...args);
  }
  useHandoff(...args: Parameters<Database["useHandoff"]>) {
    return this.inner.useHandoff(...args);
  }
  createSession(...args: Parameters<Database["createSession"]>) {
    return this.inner.createSession(...args);
  }
  findSession(...args: Parameters<Database["findSession"]>) {
    return this.inner.findSession(...args);
  }
  extendSession(...args: Parameters<Database["extendSession"]>) {
    return this.inner.extendSession(...args);
  }
  deleteSession(...args: Parameters<Database["deleteSession"]>) {
    return this.inner.deleteSession(...args);
  }
  countRequest(...args: Parameters<Database["countRequest"]>) {
    return this.inner.countRequest(...args);
  }
  pruneExpired(...args: Parameters<Database["pruneExpired"]>) {
    return this.inner.pruneExpired(...args);
  }
}
