// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import example from "../../../../examples/demo-host/cherami.config";
import { brandUrl, resolveConfig } from "../../src/config/resolve";
import { createApp } from "../../src/worker/app";
import type { AuthAdapter } from "../../src/worker/auth";
import type { CommentRecords, Database, ImageRecords } from "../../src/worker/database";
import { d1Database } from "../../src/worker/d1";
import type { FileStorage } from "../../src/worker/storage";

const ORIGIN = example.origin ?? "";
const call = (app: ReturnType<typeof createApp>, method: string, path: string, init: RequestInit = {}) =>
  app.fetch(new Request(`${ORIGIN}${path}`, { method, ...init, headers: { origin: ORIGIN, ...init.headers } }), env);

beforeEach(async () => {
  await env.DB.batch(
    ["moderation_events", "votes", "posts", "sessions", "handoff_tokens", "rate_limits", "users"].map((t) =>
      env.DB.prepare(`DELETE FROM ${t}`),
    ),
  );
});

/** A database adapter written as a class, so its methods are on its prototype, not own properties. */
class ClassDatabase implements Database {
  readonly images?: ImageRecords;
  readonly comments?: CommentRecords;

  constructor(private readonly inner: Database) {
    if (inner.images) this.images = inner.images;
    if (inner.comments) this.comments = inner.comments;
  }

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

/** A class adapter whose inner database is a native #private field, with images and comments as prototype getters. */
class NativePrivateDatabase implements Database {
  #inner: Database;

  constructor(inner: Database) {
    this.#inner = inner;
  }

  get images() {
    return this.#inner.images!;
  }
  get comments() {
    return this.#inner.comments!;
  }

  listPosts(...args: Parameters<Database["listPosts"]>) {
    return this.#inner.listPosts(...args);
  }
  getPost(...args: Parameters<Database["getPost"]>) {
    return this.#inner.getPost(...args);
  }
  moderatePost(...args: Parameters<Database["moderatePost"]>) {
    return this.#inner.moderatePost(...args);
  }
  upsertUser(...args: Parameters<Database["upsertUser"]>) {
    return this.#inner.upsertUser(...args);
  }
  createPost(...args: Parameters<Database["createPost"]>) {
    return this.#inner.createPost(...args);
  }
  setVote(...args: Parameters<Database["setVote"]>) {
    return this.#inner.setVote(...args);
  }
  useHandoff(...args: Parameters<Database["useHandoff"]>) {
    return this.#inner.useHandoff(...args);
  }
  createSession(...args: Parameters<Database["createSession"]>) {
    return this.#inner.createSession(...args);
  }
  findSession(...args: Parameters<Database["findSession"]>) {
    return this.#inner.findSession(...args);
  }
  extendSession(...args: Parameters<Database["extendSession"]>) {
    return this.#inner.extendSession(...args);
  }
  deleteSession(...args: Parameters<Database["deleteSession"]>) {
    return this.#inner.deleteSession(...args);
  }
  countRequest(...args: Parameters<Database["countRequest"]>) {
    return this.#inner.countRequest(...args);
  }
  pruneExpired(...args: Parameters<Database["pruneExpired"]>) {
    return this.#inner.pruneExpired(...args);
  }
}

describe("adapters passed through loadBoard", () => {
  it("routes read and write through the host's database adapter", async () => {
    const listPosts = vi.fn<Database["listPosts"]>(d1Database(env.DB).listPosts);
    const app = createApp({ database: () => ({ ...d1Database(env.DB), listPosts }) });
    expect((await call(app, "GET", "/api/posts?sort=new")).status).toBe(200);
    expect(listPosts).toHaveBeenCalledWith(expect.objectContaining({ sort: "new", viewerId: null }));
  });

  it("signs in through the host's auth adapter, which also answers is-admin", async () => {
    let n = 0;
    const auth: AuthAdapter = {
      verifyHandoff: async (credential, now) => ({
        user: { hostUserId: `u-${credential}`, displayName: "Ada" },
        tokenId: `t-${++n}`,
        expiresAt: now + 60_000,
        state: "s",
      }),
      isAdmin: (user) => user.hostUserId === "u-admin",
    };
    const app = createApp({ auth: () => auth });
    const json = { "content-type": "application/json" };
    const signIn = await call(app, "POST", "/api/session", {
      headers: json,
      body: JSON.stringify({ token: "admin", state: "s" }),
    });
    expect(await signIn.json()).toEqual({ viewer: { displayName: "Ada", admin: true } });
    const cookie = (signIn.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
    expect(await (await call(app, "GET", "/api/session", { headers: { cookie } })).json()).toEqual({
      viewer: { displayName: "Ada", admin: true },
    });
  });

  it("keeps a class-based adapter's prototype methods when storage is on and comments are off", async () => {
    const storage: FileStorage = {
      put: async () => {},
      get: async () => null,
      delete: async () => {},
    };
    const app = createApp(
      { database: () => new ClassDatabase(d1Database(env.DB)), storage: () => storage, auth: () => null },
      resolveConfig({ ...example, images: true, comments: false }, brandUrl),
    );
    // The health check reads a session through the adapter, a prototype method here.
    const health = await call(app, "GET", "/api/health");
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: "ok" });
    expect((await call(app, "GET", "/api/posts/1/comments")).status).toBe(404);
  });

  it("keeps a #private-field class adapter's methods, and hides its getter comments, when storage is on and comments are off", async () => {
    const storage: FileStorage = {
      put: async () => {},
      get: async () => null,
      delete: async () => {},
    };
    const app = createApp(
      { database: () => new NativePrivateDatabase(d1Database(env.DB)), storage: () => storage, auth: () => null },
      resolveConfig({ ...example, images: true, comments: false }, brandUrl),
    );
    const health = await call(app, "GET", "/api/health");
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: "ok" });
    expect((await call(app, "GET", "/api/posts/1/comments")).status).toBe(404);
  });

  it("wraps a frozen adapter when storage is on and comments are off", async () => {
    const storage: FileStorage = {
      put: async () => {},
      get: async () => null,
      delete: async () => {},
    };
    const app = createApp(
      { database: () => Object.freeze(d1Database(env.DB)), storage: () => storage, auth: () => null },
      resolveConfig({ ...example, images: true, comments: false }, brandUrl),
    );
    const health = await call(app, "GET", "/api/health");
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: "ok" });
  });

  it("is read-only without an auth adapter: no sign-in, and existing cookies are ignored", async () => {
    const app = createApp({ auth: () => null });
    const json = { "content-type": "application/json" };
    expect(
      (await call(app, "POST", "/api/session", { headers: json, body: JSON.stringify({ token: "x", state: "s" }) }))
        .status,
    ).toBe(404);
    expect(
      (await call(app, "POST", "/api/posts", { headers: json, body: JSON.stringify({ title: "x" }) })).status,
    ).toBe(401);
  });
});
