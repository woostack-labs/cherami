// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { env } from "cloudflare:test";
import { decodeJwt, exportJWK, generateKeyPair } from "jose";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CheramiConfig } from "../../src/config/types";
import { createFeedbackDraftLaunch, createLaunchUrl, mintHandoffToken } from "../../src/host";
import { DRAFT_REGISTRATION_PATH } from "../../src/host/app-details";
import { APP_DETAILS_TTL } from "../../src/worker/app-details";
import { createHandler } from "../../src/worker/handler";
import { d1Database } from "../../src/worker/d1";
import { jwtAuth } from "../../src/worker/handoff";
import type { BoardInputs } from "../../src/worker/board";

const BOARD = "https://board.example.test/products/lantern/feedback";
const ORIGIN = new URL(BOARD).origin;
const SECRET = "a-test-secret-with-at-least-thirty-two-bytes";
const ADMIN = { id: "admin", name: "Morgan" };
const REPORTER = { id: "reporter", name: "Morgan" };
const FIELDS = [
  { label: "Private build canary", value: "BUILD-CANARY-23" },
  { label: "Error code", value: "TEST-E17" },
];
const config = (url = BOARD, adminUserIds = [ADMIN.id]): CheramiConfig => ({
  name: "Lantern",
  url,
  appDetails: true,
  host: { adminUserIds, signInUrl: "https://app.example.test/sign-in?next={returnTo}" },
});
const assets = {
  fetch: async () =>
    new Response("<html><head></head><body></body></html>", { headers: { "content-type": "text/html" } }),
};
const inputs = (): BoardInputs => ({ database: d1Database(env.DB), assets, secret: SECRET });
const board = () => createHandler(config(), inputs());
type Send = ReturnType<typeof board>;
const tokenOf = (url: string) => new URLSearchParams(new URL(url).hash.slice(1)).get("launch")!;
const cookieOf = (response: Response) => response.headers.get("set-cookie")?.split(";")[0] ?? "";
const noStore = (response: Response) => {
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.has("etag")).toBe(false);
  expect(response.headers.has("location")).toBe(false);
};
const request = (
  send: Send,
  path: string,
  options: { cookie?: string; method?: string; body?: unknown; origin?: string } = {},
) =>
  send(
    new Request(`${BOARD}${path}`, {
      method: options.method ?? (options.body ? "POST" : "GET"),
      headers: {
        origin: options.origin ?? ORIGIN,
        cookie: options.cookie ?? "",
        "content-type": "application/json",
        "if-none-match": "*",
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    }),
  );
const exchange = (send: Send, url: string, cookie?: string) =>
  request(send, "/api/session/launch", { body: { token: tokenOf(url) }, ...(cookie ? { cookie } : {}) });
const stage = (send: Send, fields = FIELDS) =>
  createFeedbackDraftLaunch({ boardUrl: BOARD, user: REPORTER, secret: SECRET, fields, register: send });
const signIn = async (send: Send, user = ADMIN) =>
  cookieOf(await exchange(send, await createLaunchUrl({ boardUrl: BOARD, user, secret: SECRET })));
const read = (send: Send, id: number, cookie = "") => request(send, `/api/admin/posts/${id}/app-details`, { cookie });
const count = async (table: string) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<number>("n"))!;
const assertNoDetails = async (response: Response) => {
  const text = await response.text();
  for (const { label, value } of FIELDS) {
    expect(text).not.toContain(label);
    expect(text).not.toContain(value);
  }
  expect(text).not.toMatch(/"(?:fields|hasAppDetails|appDetailsCount)"\s*:/);
  if (!response.headers.get("content-type")?.includes("text/html")) expect(text).not.toContain('"appDetails":');
};

beforeEach(async () => {
  await env.DB.batch(
    ["feedback_draft_stage", "posts", "users", "handoff_tokens", "rate_limits"].map((table) =>
      env.DB.prepare(`DELETE FROM ${table}`),
    ),
  );
});

describe("private app drafts, through the mounted board", () => {
  it("stages in the body, clears it at first pickup, and never publishes on launch or replay", async () => {
    const send = board();
    const launch = await stage(send);
    const url = new URL(launch);
    expect(url.origin + url.pathname).toBe(`${BOARD}/`);
    expect(url.search).toBe("");
    const claims = decodeJwt(tokenOf(launch));
    expect(Object.keys(claims).sort()).toEqual(["aud", "draft", "exp", "iat", "jti", "name", "sub"]);
    for (const { label, value } of FIELDS) {
      expect(launch).not.toContain(label);
      expect(launch).not.toContain(value);
    }
    expect(await count("posts")).toBe(0);
    const raced = await Promise.all([exchange(send, launch), exchange(send, launch)]);
    expect(raced.map((r) => r.status).sort()).toEqual([200, 401]);
    const response = raced.find((r) => r.ok)!;
    noStore(response);
    const { draft } = await response.json<{ draft: { fields: unknown; binding: string } }>();
    expect(draft.fields).toEqual(FIELDS);
    expect(cookieOf(response)).toMatch(/^__Secure-cherami_session=/);
    expect(draft.binding).not.toContain(cookieOf(response).split("=")[1]!);
    expect(await env.DB.prepare("SELECT fields FROM feedback_draft_stage").first()).toEqual({ fields: null });
    noStore(raced.find((r) => !r.ok)!);
    await assertNoDetails(await request(send, "/api/session", { cookie: cookieOf(response) }));
    expect(await count("posts")).toBe(0);
    expect(await count("votes")).toBe(0);
  });

  it("keeps only the selection, denies author/anonymous, and never projects the sidecar", async () => {
    const send = board();
    const draftResponse = await exchange(send, await stage(send));
    const cookie = cookieOf(draftResponse);
    const { draft } = await draftResponse.json<{ draft: { binding: string } }>();
    const publish = (title: string, fields?: typeof FIELDS) =>
      request(send, "/api/feedback-drafts/post", {
        cookie,
        body: {
          post: { title, details: "Public feedback" },
          binding: draft.binding,
          includeAppDetails: Boolean(fields),
          ...(fields ? { fields } : {}),
        },
      });
    const plain = await publish("Plain");
    expect(plain.status).toBe(201);
    const plainId = (await plain.json<{ post: { id: number } }>()).post.id;
    expect(await count("post_app_details")).toBe(0);
    const refused = await publish("Empty affirmative", []);
    expect(refused.status).toBe(400);
    expect(await count("posts")).toBe(1);
    const saved = await publish("With details", [FIELDS[0]!]);
    noStore(saved);
    expect(saved.status).toBe(201);
    const { post } = await saved.clone().json<{ post: { id: number; voteCount: number; voted: boolean } }>();
    expect(post).toMatchObject({ voteCount: 1, voted: true });
    await assertNoDetails(saved);
    expect(await count("post_app_details")).toBe(1);
    const admin = await signIn(send);
    const withFields = await read(send, post.id, admin);
    noStore(withFields);
    expect(await withFields.json()).toEqual({ fields: [FIELDS[0]] });
    expect(await (await read(send, plainId, admin)).json()).toEqual({ fields: [] });
    for (const [credential, status] of [
      ["", 401],
      [cookie, 403],
    ] as const) {
      const denied = await read(send, post.id, credential);
      noStore(denied);
      expect(denied.status).toBe(status);
      await assertNoDetails(denied);
    }
    for (const path of ["/api/posts", `/api/posts/${post.id}`, `/api/posts/${post.id}/timeline`, "/"]) {
      for (const viewer of ["", admin]) await assertNoDetails(await request(send, path, { cookie: viewer }));
    }
    expect(await (await request(send, "/api/posts?q=BUILD-CANARY-23")).json()).toMatchObject({ posts: [] });
    const hidden = await request(send, `/api/posts/${post.id}`, {
      method: "PATCH",
      cookie: admin,
      body: { hidden: true },
    });
    expect(hidden.status).toBe(200);
    await assertNoDetails(hidden);
    expect(await (await read(send, post.id, admin)).json()).toEqual({ fields: [FIELDS[0]] });
    const noLongerAdmin = createHandler(config(BOARD, []), inputs());
    expect((await read(noLongerAdmin, post.id, admin)).status).toBe(403);
    await request(send, "/api/session", { method: "DELETE", cookie: admin });
    expect((await read(send, post.id, admin)).status).toBe(401);
    const freshAdmin = await signIn(send);
    await env.DB.prepare("UPDATE post_app_details SET expires_at = ? WHERE post_id = ?")
      .bind(Date.now(), post.id)
      .run();
    expect(await (await read(send, post.id, freshAdmin)).json()).toEqual({ fields: [] });
    expect(await count("post_app_details")).toBe(1);
    await inputs().database.appDetails!.prune(Date.now() + APP_DETAILS_TTL);
    expect(await count("post_app_details")).toBe(0);
  });

  it("disallows an old binding after replacing the session, even for the same reporter", async () => {
    const send = board();
    const first = await exchange(send, await stage(send));
    const { draft } = await first.json<{ draft: { binding: string } }>();
    const oldCookie = cookieOf(first);
    const second = await exchange(send, await stage(send, []), oldCookie);
    expect(await second.json()).toMatchObject({ draft: { fields: [] } });
    const cookie = cookieOf(second);
    expect(cookie).not.toBe(oldCookie);
    const check = await request(send, "/api/feedback-drafts/check", { cookie, body: { binding: draft.binding } });
    noStore(check);
    expect(await check.json()).toEqual({ match: false });
    const response = await request(send, "/api/feedback-drafts/post", {
      cookie,
      body: { binding: draft.binding, includeAppDetails: false, post: { title: "Do not save" } },
    });
    expect(response.status).toBe(403);
    noStore(response);
    expect(await count("posts")).toBe(0);
  });

  it("does not accept registration as sign-in or allow a registration retry to re-arm a consumed stage", async () => {
    const send = board();
    let registrationBody: unknown;
    const launch = await createFeedbackDraftLaunch({
      boardUrl: BOARD,
      user: REPORTER,
      secret: SECRET,
      fields: FIELDS,
      register: async (registration) => {
        registrationBody = await registration.clone().json();
        return send(registration);
      },
    });
    const body = registrationBody as { token: string };
    expect((await request(send, "/api/session/launch", { body })).status).toBe(401);
    expect((await request(send, "/api/session", { body: { ...(body as object), state: "state" } })).status).toBe(401);
    expect((await request(send, DRAFT_REGISTRATION_PATH, { body: { token: tokenOf(launch) } })).status).toBe(401);
    const handoff = await mintHandoffToken({ boardUrl: BOARD, user: REPORTER, secret: SECRET, state: "state" });
    expect((await request(send, DRAFT_REGISTRATION_PATH, { body: { token: handoff } })).status).toBe(401);
    expect((await exchange(send, launch)).status).toBe(200);
    expect((await request(send, DRAFT_REGISTRATION_PATH, { body })).status).toBe(409);
    expect(await count("feedback_draft_stage")).toBe(1);
    const elsewhere = await send(new Request(`${ORIGIN}/feedback-drafts/register`, { method: "POST" }));
    expect(elsewhere.status).toBe(404);
  });

  it("will not recover an expired stage and sanitizes sensitive middleware/storage errors", async () => {
    const send = board();
    const launch = await stage(send);
    await env.DB.prepare("UPDATE feedback_draft_stage SET expires_at = ?").bind(Date.now()).run();
    expect(await (await exchange(send, launch)).json()).toMatchObject({ draft: { fields: [], unavailable: true } });
    const admin = await signIn(send);
    const refused = await request(send, "/api/feedback-drafts/check", { origin: "https://elsewhere.test", body: {} });
    expect(refused.status).toBe(403);
    noStore(refused);
    const broken = inputs();
    broken.database.appDetails!.read = async () => {
      throw new Error(FIELDS[0]!.value);
    };
    const logs = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const error = await read(createHandler(config(), broken), 1, admin);
      expect(error.status).toBe(503);
      noStore(error);
      expect(await error.json()).toEqual({ error: "app_details_unavailable" });
      expect(JSON.stringify(logs.mock.calls)).not.toContain(FIELDS[0]!.value);
    } finally {
      logs.mockRestore();
    }
  });

  it("works with an issued ES256 credential on a root board", async () => {
    const url = "https://feedback.example.test";
    const { publicKey, privateKey } = await generateKeyPair("ES256", { extractable: true });
    const key = { privateKey, kid: "sample", alg: "ES256" };
    const issuer = "https://app.example.test";
    const auth = jwtAuth({
      url,
      host: { algorithms: [key.alg], adminUserIds: [], jwksUrl: null, issuer },
      keys: async () => ({ keys: [{ ...(await exportJWK(publicKey)), kid: key.kid, alg: key.alg }] }),
    });
    const send = createHandler(config(url), { ...inputs(), auth });
    const link = await createFeedbackDraftLaunch({
      boardUrl: url,
      user: REPORTER,
      key,
      issuer,
      fields: FIELDS,
      register: send,
    });
    const response = await send(
      new Request(`${url}/api/session/launch`, {
        method: "POST",
        headers: { origin: url, "content-type": "application/json" },
        body: JSON.stringify({ token: tokenOf(link) }),
      }),
    );
    noStore(response);
    expect(await response.json()).toMatchObject({ draft: { fields: FIELDS } });
  });
});
