// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { createClient, type Client } from "@libsql/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { libsqlTarget, migrate } from "../../src/cli/migrate";
import { publicConfig, resolveConfig } from "../../src/config/resolve";
import type { CheramiConfig } from "../../src/config/types";
import { createHandler, type BoardHandler } from "../../src/worker/handler";
import { libsqlDatabase } from "../../src/worker/libsql";
import { fixtureIssuer, PEOPLE } from "../fixtures/oidc-issuer";

const issuer = "https://issuer.example.test";
const origin = "https://board.example.test";
const appUrl = `${origin}/feedback`;
const standaloneUrl = `${origin}/ideas`;
const secret = "local-fixture-secret";
const base = { issuer, freshBoard: true, environment: "test", clientSecretEnv: "BOARD_OIDC_SECRET" } as const;
const app: CheramiConfig = {
  url: appUrl,
  name: "Mossbell",
  label: "Feedback",
  oidc: {
    ...base,
    mode: "app-linked",
    clientId: "mossbell-web",
    appName: "Mossbell",
    eligibilityClaim: "mossbell_feedback_eligible",
  },
};
const standalone: CheramiConfig = {
  url: standaloneUrl,
  name: "Reading Room",
  label: "Feedback",
  oidc: {
    ...base,
    mode: "standalone",
    clientId: "reading-web",
    clientAuth: "client_secret_post",
    approvedSubjects: [PEOPLE.jamie.sub, PEOPLE.rowan.sub],
    adminSubjects: [PEOPLE.jamie.sub],
  },
};
const assets = { fetch: async () => new Response("home") };
const clients: Client[] = [];
const setting = { BOARD_OIDC_SECRET: secret };

async function storage(migrated = true) {
  const sql = createClient({ url: ":memory:" });
  clients.push(sql);
  if (migrated) await migrate(libsqlTarget(sql), "src/worker/d1/migrations");
  return { database: libsqlDatabase(sql), sql, assets, env: setting };
}

const destination = (res: Response) => new URL(res.headers.get("location")!);
const responseCookie = (res: Response, name: string) =>
  res.headers
    .getSetCookie()
    .find((value) => value.includes(`${name}_`))
    ?.split(";")[0] ?? "";
const signInResult = (res: Response) => destination(res).searchParams.get("cherami_sign_in");
const authCookie = (res: Response) => responseCookie(res, "cherami_oidc");
const sessionCookie = (res: Response) => responseCookie(res, "cherami_session");
const send = (handler: BoardHandler, url: string | URL, cookie = "") =>
  handler(new Request(url, { headers: { cookie } }));

async function start(handler: BoardHandler, board: string, returnTo?: string, cookie = "") {
  const startURL = new URL(`${board}/api/auth/start`);
  if (returnTo) startURL.searchParams.set("returnTo", returnTo);
  const res = await send(handler, startURL, cookie);
  expect(res.status).toBe(303);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(res.headers.get("referrer-policy")).toBe("no-referrer");
  const provider = destination(res);
  expect(provider.origin).toBe(issuer);
  expect(provider.searchParams.get("redirect_uri")).toBe(`${board}/api/auth/callback`);
  return { provider, browser: authCookie(res) };
}

let provider: Awaited<ReturnType<typeof fixtureIssuer>>;
let redirected: string | undefined;
let fetches: string[];
beforeEach(async () => {
  provider = await fixtureIssuer(issuer, {
    "mossbell-web": { callback: `${appUrl}/api/auth/callback`, secret, auth: "basic" },
    "reading-web": { callback: `${standaloneUrl}/api/auth/callback`, secret, auth: "post" },
  });
  redirected = undefined;
  fetches = [];
  vi.stubGlobal("fetch", async (target: URL, options: RequestInit) => {
    fetches.push(target.origin);
    if (options.redirect !== "manual") throw new Error("OIDC redirect policy must refuse redirects");
    if (target.origin !== issuer) throw new Error("Only the local fixture may receive requests");
    if (redirected && target.pathname === "/.well-known/openid-configuration") {
      return Response.json({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        jwks_uri: `${issuer}/keys`,
        token_endpoint: redirected,
        code_challenge_methods_supported: ["S256"],
      });
    }
    return provider.fetch(new Request(target, options));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  clients.splice(0).forEach((sql) => sql.close());
});

describe("OIDC web sign-in", () => {
  it("uses a path-qualified callback; fails closed on eligibility and cancellation, then admits the right app viewer", async () => {
    const input = await storage();
    const board = createHandler(app, input);
    expect((await send(board, `${appUrl}/api/posts`)).status).toBe(401);
    expect((await send(board, `${appUrl}/mcp`)).status).toBe(404);
    expect((await send(board, `${origin}/api/auth/start`)).status).toBe(404);

    for (const [person, reason] of [
      ["eli", "denied"],
      ["missing", "denied"],
      ["cancel", "canceled"],
    ] as const) {
      const attempt = await start(board, appUrl);
      const res = await send(board, provider.authorize(attempt.provider, person), attempt.browser);
      expect(signInResult(res)).toBe(reason);
      expect(sessionCookie(res)).toBe("");
    }
    expect((await input.sql.execute("SELECT COUNT(*) AS n FROM users")).rows[0]?.n).toBe(0);
    const attempt = await start(board, appUrl, "/feedback/?sort=new");
    const finish = await send(board, provider.authorize(attempt.provider, "rowan"), attempt.browser);
    expect(destination(finish).href).toBe(`${appUrl}/?sort=new`);
    const session = sessionCookie(finish);
    expect(session.length > 0).toBe(true);
    for (let reload = 0; reload < 2; ++reload) {
      expect(await (await send(board, `${appUrl}/api/session`, session)).json()).toEqual({
        viewer: { id: 1, displayName: "Rowan Vale", admin: false },
      });
    }
    const users = await input.sql.execute("SELECT host_user_id, display_name FROM users");
    expect(users.rows[0]?.host_user_id).toBe(JSON.stringify(["oidc", issuer, PEOPLE.rowan.sub]));
    expect(users.rows[0]?.display_name).toBe("Rowan Vale");
    expect((await send(board, `${appUrl}/api/posts`, session)).status).toBe(200);
  });

  it("requires standalone approval, keeps equal emails separate, and signs out only this board session", async () => {
    const appStore = await storage();
    const soloStore = await storage();
    const appBoard = createHandler(app, appStore);
    const soloBoard = createHandler(standalone, soloStore);
    const login = async (board: BoardHandler, url: string, person: "rowan" | "jamie") => {
      const attempt = await start(board, url);
      return sessionCookie(await send(board, provider.authorize(attempt.provider, person), attempt.browser));
    };
    const appSession = await login(appBoard, appUrl, "rowan");
    const readerSession = await login(soloBoard, standaloneUrl, "rowan");
    const adminSession = await login(soloBoard, standaloneUrl, "jamie");
    expect(await (await send(soloBoard, `${standaloneUrl}/api/session`, readerSession)).json()).toEqual({
      viewer: { id: 1, displayName: "Rowan Vale", admin: false },
    });
    expect(await (await send(soloBoard, `${standaloneUrl}/api/session`, adminSession)).json()).toEqual({
      viewer: { id: 2, displayName: "Jamie Lin", admin: true },
    });
    expect(await (await send(soloBoard, `${standaloneUrl}/api/session`, appSession)).json()).toEqual({ viewer: null });
    expect((await soloStore.sql.execute("SELECT COUNT(*) AS n FROM users")).rows[0]?.n).toBe(2);
    const denied = await start(soloBoard, standaloneUrl);
    expect(signInResult(await send(soloBoard, provider.authorize(denied.provider, "eli"), denied.browser))).toBe(
      "denied",
    );

    const revoked = createHandler(
      { ...standalone, oidc: { ...standalone.oidc!, mode: "standalone", approvedSubjects: [PEOPLE.jamie.sub] } },
      soloStore,
    );
    expect(await (await send(revoked, `${standaloneUrl}/api/session`, readerSession)).json()).toEqual({ viewer: null });
    const logout = await soloBoard(
      new Request(`${standaloneUrl}/api/session`, { method: "DELETE", headers: { origin, cookie: adminSession } }),
    );
    expect(logout.status).toBe(200);
    expect(await (await send(soloBoard, `${standaloneUrl}/api/session`, adminSession)).json()).toEqual({
      viewer: null,
    });
    expect(await (await send(appBoard, `${appUrl}/api/session`, appSession)).json()).toEqual({
      viewer: { id: 1, displayName: "Rowan Vale", admin: false },
    });
  });

  it.each([
    ["app-linked", app, appUrl],
    ["standalone", standalone, standaloneUrl],
  ] as const)("%s: ends a session 30 days after sign-in, and its cookie with it", async (_mode, config, url) => {
    const input = await storage();
    const board = createHandler(config, input);
    const day = 86_400_000;
    const signedInAt = Date.now();
    vi.useFakeTimers({ toFake: ["Date"], now: signedInAt });
    const login = async (returnTo?: string, cookie = "") => {
      const attempt = await start(board, url, returnTo, cookie);
      const browser = `${attempt.browser}; ${cookie}`;
      return send(board, provider.authorize(attempt.provider, "rowan"), browser);
    };
    const visit = async (cookie: string) => {
      const res = await send(board, `${url}/api/session`, cookie);
      expect(res.headers.getSetCookie()).toEqual([]);
      return ((await res.json()) as { viewer: unknown }).viewer !== null;
    };
    try {
      const finish = await login();
      expect(finish.headers.getSetCookie().find((c) => c.includes("cherami_session_"))).toContain("Max-Age=2592000");
      const session = sessionCookie(finish);
      for (let at = 1; at < 30; at++) {
        vi.setSystemTime(signedInAt + at * day);
        expect(await visit(session)).toBe(true);
      }
      // As v0.10.0 left it: renewed on day 29.
      await input.sql.execute({ sql: "UPDATE sessions SET expires_at = ?", args: [signedInAt + 59 * day] });
      vi.setSystemTime(signedInAt + 30 * day - 1);
      expect(await visit(session)).toBe(true);
      vi.setSystemTime(signedInAt + 30 * day);
      expect(await visit(session)).toBe(false);
      expect((await send(board, `${url}/api/posts`, session)).status).toBe(401);

      const page = `${new URL(url).pathname}/posts/7`;
      const again = await login(page, session);
      expect(provider.exchanges()).toBe(2);
      expect(destination(again).href).toBe(`${url}/posts/7`);
      expect(await visit(sessionCookie(again))).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([false, undefined])("refuses someone whose claim is now %s when they sign in again", async (claim) => {
    const board = createHandler(app, await storage());
    const login = async () => {
      const attempt = await start(board, appUrl);
      return send(board, provider.authorize(attempt.provider, "rowan"), attempt.browser);
    };
    expect(sessionCookie(await login())).not.toBe("");
    Object.assign(PEOPLE.rowan, { mossbell_feedback_eligible: claim });
    try {
      const refused = await login();
      expect(signInResult(refused)).toBe("denied");
      expect(sessionCookie(refused)).toBe("");
    } finally {
      PEOPLE.rowan.mossbell_feedback_eligible = true;
    }
  });

  it("doesn't exchange with the wrong browser, board or state, and spends a callback once even in parallel", async () => {
    const board = createHandler(app, await storage());
    const other = createHandler(standalone, await storage());
    const attempt = await start(board, appUrl, "https://off-board.example.test/outside");
    const valid = provider.authorize(attempt.provider, "rowan");
    const wrongState = new URL(valid);
    wrongState.searchParams.set("state", "a".repeat(43));
    const wrongBoard = new URL(`${standaloneUrl}/api/auth/callback${valid.search}`);
    expect(signInResult(await send(board, valid))).toBe("again");
    expect(signInResult(await send(other, wrongBoard, attempt.browser))).toBe("again");
    expect(signInResult(await send(board, wrongState, attempt.browser))).toBe("again");
    expect(provider.exchanges()).toBe(0);
    const callbacks = await Promise.all([send(board, valid, attempt.browser), send(board, valid, attempt.browser)]);
    expect(callbacks.map(signInResult).filter(Boolean)).toEqual(["again"]);
    const accepted = callbacks.find((response) => signInResult(response) === null)!;
    expect(destination(accepted).href).toBe(`${appUrl}/`);
    expect(provider.exchanges()).toBe(1);
    expect(signInResult(await send(board, valid, attempt.browser))).toBe("again");
    expect(provider.exchanges()).toBe(1);
  });

  it("keeps cookie names distinct even when environments use the same host and path on different ports", async () => {
    const otherUrl = "https://board.example.test:444/feedback";
    const config = { ...app, url: otherUrl, oidc: { ...app.oidc!, environment: "alternate", clientId: "alternate" } };
    provider = await fixtureIssuer(issuer, {
      "mossbell-web": { callback: `${appUrl}/api/auth/callback`, secret, auth: "basic" },
      alternate: { callback: `${otherUrl}/api/auth/callback`, secret, auth: "basic" },
    });
    const first = createHandler(app, await storage());
    const second = createHandler(config, await storage());
    const a = await start(first, appUrl);
    const b = await start(second, otherUrl);
    expect(a.browser.split("=")[0]).not.toBe(b.browser.split("=")[0]);
    const cookieA = sessionCookie(await send(first, provider.authorize(a.provider, "rowan"), a.browser));
    const cookieB = sessionCookie(await send(second, provider.authorize(b.provider, "jamie"), b.browser));
    expect(cookieA.split("=")[0]).not.toBe(cookieB.split("=")[0]);
    const all = `${cookieA}; ${cookieB}`;
    expect(await (await send(first, `${appUrl}/api/session`, all)).json()).toEqual({
      viewer: { id: 1, displayName: "Rowan Vale", admin: false },
    });
    expect(await (await send(second, `${otherUrl}/api/session`, all)).json()).toEqual({
      viewer: { id: 1, displayName: "Jamie Lin", admin: false },
    });
  });

  it("fails securely on invalid signatures, claims, authorization issuer, and code verifier", async () => {
    const board = createHandler(app, await storage());
    for (const invalid of ["signature", "issuer", "audience", "multi-audience", "nonce", "expiry", "pkce"] as const) {
      const attempt = await start(board, appUrl, "/ideas/");
      const res = await send(board, provider.authorize(attempt.provider, "rowan", invalid), attempt.browser);
      expect(signInResult(res)).toMatch(/^(denied|unavailable)$/);
      expect(sessionCookie(res)).toBe("");
      expect(destination(res).pathname).toBe("/feedback/");
    }
    const attempt = await start(board, appUrl);
    const callback = provider.authorize(attempt.provider, "rowan");
    callback.searchParams.set("iss", "https://other-issuer.example.test");
    const before = provider.exchanges();
    expect(signInResult(await send(board, callback, attempt.browser))).toBe("unavailable");
    expect(provider.exchanges()).toBe(before);
  });

  it("logs one line with the step and error code when the provider is down", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const board = createHandler(app, await storage());
      vi.stubGlobal("fetch", async () => {
        throw new TypeError("fetch failed", {
          cause: Object.assign(new Error(`connect with ${secret}`), { code: "ECONNREFUSED" }),
        });
      });
      expect(signInResult(await send(board, `${appUrl}/api/auth/start`))).toBe("unavailable");
      expect(log.mock.calls).toEqual([["cherami: sign-in unavailable (discovery: ECONNREFUSED)"]]);
    } finally {
      log.mockRestore();
    }
  });

  it("logs one line with the step and error code, no code, token or secret, when the client secret is wrong", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const board = createHandler(app, { ...(await storage()), env: { BOARD_OIDC_SECRET: "wrong-fixture-secret" } });
      const attempt = await start(board, appUrl);
      const callback = provider.authorize(attempt.provider, "rowan");
      expect(signInResult(await send(board, callback, attempt.browser))).toBe("unavailable");
      expect(provider.exchanges()).toBe(1);
      expect(log.mock.calls).toEqual([["cherami: sign-in unavailable (exchange: OAUTH_RESPONSE_BODY_ERROR)"]]);
    } finally {
      log.mockRestore();
    }
  });

  it("does not contact an untrusted discovered endpoint", async () => {
    redirected = "https://unexpected-endpoint.example.test/token";
    const board = createHandler(app, await storage());
    const res = await send(board, `${appUrl}/api/auth/start`);
    expect(signInResult(res)).toBe("unavailable");
    expect(authCookie(res)).toBe("");
    expect(fetches).toEqual([issuer]);
  });

  it("serves the shell and assets without storage and keeps legacy health errors structured", async () => {
    const input = await storage();
    const error = new Error("database connection refused");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const unavailable = async () => {
        throw error;
      };
      const binding = vi.fn<typeof unavailable>(unavailable);
      const bindFresh = vi.fn<typeof unavailable>(unavailable);
      const database = { ...input.database, oidc: { ...input.database.oidc!, binding, bindFresh } };
      const fixtureAssets = {
        fetch: async (request: Request) =>
          new URL(request.url).pathname === "/app.js"
            ? new Response("// asset", { headers: { "content-type": "text/javascript" } })
            : new Response("<html><head></head><body></body></html>", { headers: { "content-type": "text/html" } }),
      };
      const legacy = createHandler({ url: appUrl, name: "Legacy" }, { ...input, database, assets: fixtureAssets });
      const modern = createHandler(app, { ...input, database, assets: fixtureAssets });
      for (const handler of [legacy, modern]) {
        const shell = await send(handler, `${appUrl}/`);
        expect(shell.status).toBe(200);
        expect(await shell.text()).toContain('id="cherami-config"');
        const asset = await send(handler, `${appUrl}/app.js`);
        expect(asset.status).toBe(200);
        expect(await asset.text()).toBe("// asset");
      }
      expect(binding).not.toHaveBeenCalled();
      expect(bindFresh).not.toHaveBeenCalled();
      const health = await send(legacy, `${appUrl}/api/health`, "cherami_session=unused");
      expect(health.status).toBe(503);
      expect(await health.json()).toEqual({ error: "database_unavailable" });
      const response = await send(legacy, `${appUrl}/api/posts`);
      expect(response.status).toBe(500);
      expect(await response.text()).toBe("Internal Server Error");
      expect(log).toHaveBeenCalledWith(error);
    } finally {
      log.mockRestore();
    }
  });

  it("refuses a non-fresh store, wrong environment, old schema, missing secret or missing adapter capability", async () => {
    const input = await storage();
    const { oidc: _remove, ...withoutOidc } = input.database;
    expect(() => createHandler(app, { ...input, database: withoutOidc })).toThrow(/does not support OIDC/);
    expect(() => createHandler(app, { ...input, env: {} })).toThrow(/missing protected OIDC client secret/);
    expect(() => resolveConfig({ ...app, host: { signInUrl: `${issuer}?next={returnTo}` } })).toThrow(/legacy/);
    expect(publicConfig(resolveConfig(app))).not.toHaveProperty("oidc");
    const legacy = createHandler({ url: appUrl, name: "Legacy" }, input);
    expect((await send(legacy, `${appUrl}/api/auth/start`)).status).toBe(404);
    const modern = createHandler(app, input);
    expect((await send(modern, "https://other-board.example.test/feedback/api/session")).status).toBe(404);
    expect(await input.database.oidc!.binding()).toBeNull();
    expect((await send(modern, `${appUrl}/api/session`)).status).toBe(200);
    const listPosts = vi.spyOn(input.database, "listPosts");
    for (const path of ["/api/session", "/api/posts", "/api/health", "/mcp"]) {
      const refused = await send(legacy, `${appUrl}${path}`);
      expect(refused.status).toBe(503);
      expect(await refused.json()).toEqual({ error: "board_storage_unavailable" });
    }
    expect(listPosts).not.toHaveBeenCalled();
    const wrong = createHandler({ ...app, oidc: { ...app.oidc!, environment: "another" } }, input);
    expect((await send(wrong, `${appUrl}/api/session`)).status).toBe(503);
    const oldSchema = await storage(false);
    expect((await send(createHandler(app, oldSchema), `${appUrl}/api/session`)).status).toBe(503);
    expect(await oldSchema.database.oidc!.binding()).toBeUndefined();
    const oldStore = await storage();
    await oldStore.database.upsertUser({ hostUserId: "old", displayName: "Existing" }, 100);
    expect((await send(createHandler(app, oldStore), `${appUrl}/api/auth/start`)).status).toBe(503);
    expect(await oldStore.database.oidc!.binding()).toBeNull();
    expect((await oldStore.sql.execute("SELECT display_name FROM users")).rows[0]?.display_name).toBe("Existing");
    expect((await oldStore.sql.execute("SELECT COUNT(*) AS n FROM oidc_transactions")).rows[0]?.n).toBe(0);
    expect(fetches).toEqual([]);
  });
});
