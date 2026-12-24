// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { createHandler as previousHandler, type Database as PreviousDatabase } from "cherami-previous";
import { databaseContract } from "cherami-previous/testing";
import { expect, it } from "vitest";
import { createHandler, type BoardHandler } from "../../src/worker/handler";
import type { Database } from "../../src/worker/database";
import type { PostDetail, PostPage } from "../../src/worker/posts";

/**
 * Going back to the previous release and leaving the database migrated: its own code, installed
 * from its tag (`cherami-previous` in package.json), on the current schema. Each database's test
 * file calls it with a factory that returns both releases' adapters on one empty database.
 */
const BOARD = "https://feedback.example.com";
const config = { url: BOARD, name: "Example", comments: "signed-in" } as const;
const assets = { fetch: async () => new Response("not found", { status: 404 }) };
const auth = {
  verifyHandoff: async (credential: string, now: number) => ({
    user: { hostUserId: credential, displayName: credential },
    tokenId: crypto.randomUUID(),
    expiresAt: now + 60_000,
    state: "s",
  }),
  isAdmin: (user: { hostUserId: string }) => user.hostUserId === "admin",
};

interface RollbackSubject {
  db: Database;
  previous: PreviousDatabase;
  deletePost(id: number): Promise<void>;
}

export function rollbackContract(name: string, setup: () => Promise<RollbackSubject>) {
  databaseContract(`the previous release on the current schema, ${name}`, async () => {
    const { previous, deletePost } = await setup();
    return { db: previous, deletePost };
  });

  it(`keeps posts and sign-in after going back to the previous release, ${name}`, async () => {
    const { db: current, previous } = await setup();
    let handler: BoardHandler = createHandler(config, { database: current, auth, assets });
    const call = async <T>(status: number, method: string, path: string, body?: unknown, cookie = "") => {
      const headers = { origin: BOARD, cookie, "content-type": "application/json" };
      const init = { method, headers, body: body === undefined ? null : JSON.stringify(body) };
      const response = await handler(new Request(`${BOARD}${path}`, init));
      expect(response.status).toBe(status);
      return { response, json: (await response.json()) as T };
    };
    const signIn = async (who: string) => {
      const { response } = await call(200, "POST", "/api/session", { token: who, state: "s" });
      return response.headers.get("set-cookie")!.split(";")[0]!;
    };

    const member = await signIn("member");
    const { json: kept } = await call<{ post: PostDetail }>(201, "POST", "/api/posts", { title: "Kept" }, member);
    const reporter = await current.upsertUser({ hostUserId: "reporter", displayName: "reporter" }, Date.now());
    await current.appDetails!.createPost(reporter, { title: "With app details", details: "" }, Date.now(), [
      { label: "Build", value: "7" },
    ]);

    handler = previousHandler(config, { database: previous, auth, assets });
    expect((await call(200, "GET", "/api/session", undefined, member)).json).toMatchObject({
      viewer: { displayName: "member" },
    });
    const admin = await signIn("admin");
    const post = `/api/posts/${kept.post.id}`;
    await call(201, "POST", "/api/posts", { title: "New" }, admin);
    await call(200, "PUT", `${post}/vote`, undefined, admin);
    await call(201, "POST", `${post}/comments`, { body: "Still here" }, member);
    await call(200, "PATCH", post, { status: "planned" }, admin);
    const { json: page } = await call<PostPage>(200, "GET", "/api/posts?sort=new");
    expect(page.posts.map(({ title }) => title).sort()).toEqual(["Kept", "New", "With app details"]);
    expect(page.posts.find(({ title }) => title === "Kept")).toMatchObject({
      status: "planned",
      voteCount: 2,
      commentCount: 1,
    });
  });
}
