// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import type { Context, Hono } from "hono";
import * as client from "openid-client";
import { cookieScope, isOnBoard } from "../config/location";
import { OIDC_CALLBACK, OIDC_NOTICE_PARAM, OIDC_START } from "../config/oidc";
import { limited, noStore, type AppEnv } from "./app-request";
import type { Board } from "./board";
import { oidcUser } from "./oidc";
import { readSessionToken, sessionCookie, sha256, startSession } from "./session";

const TTL = 10 * 60_000;
const BROWSER_HANDLE = /^[A-Za-z0-9_-]{43}$/;
type Failure = "denied" | "canceled" | "again" | "unavailable";
type Step = "discovery" | "exchange" | "storage";

function browserHandle(request: Request, basePath: string, tag: string): string | null {
  const { name } = cookieScope(`cherami_oidc_${tag}`, basePath);
  const matches = (request.headers.get("cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${name}=`));
  const value = matches.length === 1 ? matches[0]!.slice(name.length + 1) : "";
  return BROWSER_HANDLE.test(value) ? value : null;
}

function browserCookie(basePath: string, tag: string, handle: string, seconds: number) {
  const { name, path } = cookieScope(`cherami_oidc_${tag}`, basePath);
  return `${name}=${handle}; Path=${basePath ? `${path}api/auth/` : path}; Secure; HttpOnly; SameSite=Lax; Max-Age=${seconds}`;
}

/** Accept only page URLs, never another board, an API path, or a URL fragment. */
function boardReturn(board: Board, value?: string | null): URL {
  const { basePath, url, origin } = board.config;
  const home = new URL(`${url}/`);
  if (
    !value?.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    value.length > 2048 ||
    [...value].some((char) => char.charCodeAt(0) <= 32)
  )
    return home;
  const candidate = new URL(value, home);
  if (!isOnBoard(candidate, { url: url!, basePath, origin: origin! })) return home;
  const path = candidate.pathname.slice(basePath.length);
  if (path !== "/" && !/^\/posts\/\d+\/?$/.test(path)) return home;
  const page = new URL(candidate.pathname, home);
  for (const key of ["sort", "status", "q"]) {
    const parameter = candidate.searchParams.get(key);
    if (parameter !== null) page.searchParams.set(key, parameter);
  }
  return page;
}

function redirect(url: URL, cookies: string[] = []) {
  const headers = new Headers({ ...noStore, location: url.href, "referrer-policy": "no-referrer" });
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return new Response(null, { status: 303, headers });
}

function failure(url: URL, reason: Failure, cookies?: string[]) {
  url.searchParams.set(OIDC_NOTICE_PARAM, reason);
  return redirect(url, cookies);
}

/** Logs the step and an error code, never the error: it or its cause can hold credentials or protocol data. */
function logFailure(step: Step, error: unknown) {
  // When the provider can't be reached, only fetch's cause has a code.
  const { code, cause } = error as { code?: unknown; cause?: { code?: unknown } };
  const known = [code, cause?.code].find((value) => typeof value === "string" && /^[A-Z0-9_]{1,64}$/.test(value));
  console.error(`cherami: sign-in unavailable (${step}: ${known ?? "no error code"})`);
}

export function oidcRoutes(app: Hono<AppEnv>, pruneAfterWrite: (c: Context<AppEnv>) => void) {
  app.get(OIDC_START, async (c) => {
    const board = c.get("board");
    const { oidc } = board;
    if (!oidc) return c.json({ error: "sign_in_not_configured" }, 404, noStore);
    if (c.req.header("sec-fetch-site") === "cross-site") return c.json({ error: "forbidden" }, 403, noStore);
    const back = boardReturn(board, c.req.query("returnTo"));
    let step: Step = "storage";
    try {
      const tooMany = await limited(c, "exchange", await sha256(`oidc start ${c.env.clientIp ?? "unknown"}`));
      pruneAfterWrite(c);
      if (tooMany) return tooMany;
      step = "discovery";
      const configuration = await oidc.discover();
      const state = client.randomState();
      const nonce = client.randomNonce();
      const verifier = client.randomPKCECodeVerifier();
      const challenge = await client.calculatePKCECodeChallenge(verifier);
      const provider = client.buildAuthorizationUrl(configuration, {
        redirect_uri: oidc.callback,
        scope: "openid profile",
        state,
        nonce,
        code_challenge: challenge,
        code_challenge_method: "S256",
      });
      step = "storage";
      const now = Date.now();
      const tag = await oidc.cookieTag();
      const handle = browserHandle(c.req.raw, board.config.basePath, tag) ?? client.randomState();
      await oidc.storage.begin(
        await sha256(handle),
        { state, nonce, verifier, returnTo: `${back.pathname}${back.search}` },
        now,
        now + TTL,
      );
      return redirect(provider, [browserCookie(board.config.basePath, tag, handle, TTL / 1000)]);
    } catch (error) {
      logFailure(step, error);
      return failure(back, "unavailable");
    }
  });

  app.get(OIDC_CALLBACK, async (c) => {
    const board = c.get("board");
    const {
      oidc,
      db,
      config: { basePath },
    } = board;
    if (!oidc) return c.json({ error: "sign_in_not_configured" }, 404, noStore);
    const callback = new URL(oidc.callback);
    callback.search = new URL(c.req.url).search;
    const tag = await oidc.cookieTag();
    const handle = browserHandle(c.req.raw, basePath, tag);
    const states = callback.searchParams.getAll("state");
    let back = boardReturn(board);
    if (!handle || states.length !== 1 || !BROWSER_HANDLE.test(states[0]!) || callback.search.length > 8192) {
      return failure(back, "again");
    }
    let cookies: string[] = [];
    let step: Step = "storage";
    try {
      const attempt = await oidc.storage.claim(await sha256(handle), states[0]!, Date.now());
      if (!attempt) return failure(back, "again");
      back = boardReturn(board, attempt.returnTo);
      cookies = [browserCookie(basePath, tag, "", 0)];
      step = "discovery";
      const configuration = await oidc.discover();
      step = "exchange";
      const tokens = await client.authorizationCodeGrant(configuration, callback, {
        expectedState: attempt.state,
        expectedNonce: attempt.nonce,
        pkceCodeVerifier: attempt.verifier,
        idTokenExpected: true,
      });
      const claims = tokens.claims();
      const user = claims ? oidcUser(oidc.config, claims) : null;
      if (!user) return failure(back, "denied", cookies);
      step = "storage";
      const now = Date.now();
      const userId = await db.upsertUser(user, now);
      const previous = readSessionToken(c.req.raw, basePath, tag);
      if (previous) await db.deleteSession(await sha256(previous));
      const session = await startSession(db, userId, now);
      cookies.push(sessionCookie(session.token, session.expiresAt, now, basePath, tag));
      return redirect(back, cookies);
    } catch (error) {
      if (error instanceof client.AuthorizationResponseError && error.error === "access_denied") {
        return failure(back, "canceled", cookies);
      }
      logFailure(step, error);
      return failure(back, "unavailable", cookies);
    }
  });
}
