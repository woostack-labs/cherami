// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import type { Hono } from "hono";
import { OIDC_CALLBACK, OIDC_START } from "../config/oidc";
import type { BoardConfig } from "../config/types";
import { noStore, type AppEnv, type Platform } from "./app-request";
import { loadBoard, type Board } from "./board";
import { privatePath, PRIVATE_NO_STORE } from "./feedback-drafts";
import { can, getViewer } from "./identity";
import { LEGACY_STORE } from "./oidc-storage";

const publicSessionPaths = new Set([OIDC_START, OIDC_CALLBACK, "/api/session", "/api/session/launch", "/api/health"]);

/**
 * Where a request lands on a board at `basePath` (such as "/feedback"; "" at the root of its host):
 * the same request with the base path taken off, for the routes; a redirect from the bare base path
 * to it with a trailing slash ("/feedback" to "/feedback/"); or a 404 for any path not under it.
 */
export function underBasePath(request: Request, basePath: string): Request | Response {
  if (!basePath) return request;
  const url = new URL(request.url);
  if (url.pathname === basePath) {
    return new Response(null, { status: 307, headers: { location: `${basePath}/${url.search}` } });
  }
  if (!url.pathname.startsWith(`${basePath}/`)) {
    return Response.json({ error: "not found" }, { status: 404, headers: { "cache-control": "no-store" } });
  }
  url.pathname = url.pathname.slice(basePath.length);
  return new Request(url, request);
}

/** A redirect the routes answered (a clean URL for a file, say) moved under the base path. */
function withBasePath(response: Response, basePath: string): Response {
  const location = response.headers.get("location");
  if (!basePath || !location?.startsWith("/") || location.startsWith("//")) return response;
  const moved = new Response(response.body, response);
  moved.headers.set("location", `${basePath}${location}`);
  return moved;
}

export function boardMiddleware(app: Hono<AppEnv>) {
  app.use(async (c, next) => {
    const { board } = c.env;
    c.set("board", board);
    if (!board.oidc) {
      // Let the existing route error handler report legacy storage failures (such as a refused
      // Postgres TLS connection), while refusing legacy access to a bound OIDC store.
      const binding = await board.db.oidc?.binding();
      if (binding != null && binding !== LEGACY_STORE) {
        return c.json({ error: "board_storage_unavailable" }, 503, noStore);
      }
    }
    // Pages and assets don't need to know who is asking; only the API does.
    if (
      !c.req.path.startsWith("/api/") ||
      (board.oidc && (c.req.path === OIDC_START || c.req.path === OIDC_CALLBACK))
    ) {
      c.set("viewer", { kind: "anonymous" });
      return next();
    }
    // Sensitive reads/checks never revive an older cookie after a session switch.
    const renew = !privatePath(c.req.path) || (c.req.path === "/api/session/launch" && !board.config.appDetails);
    const { viewer, renewedCookie } = await getViewer(c.req.raw, board, Date.now(), renew);
    c.set("viewer", viewer);
    await next();
    if (renewedCookie && !c.res.headers.has("set-cookie")) c.res.headers.append("set-cookie", renewedCookie);
  });

  app.use("/api/*", async (c, next) => {
    const viewer = c.get("viewer");
    if (!can(viewer, "read")) return c.json({ error: "forbidden" }, 403);
    if (c.get("board").oidc && viewer.kind === "anonymous" && !publicSessionPaths.has(c.req.path)) {
      return c.json({ error: "sign_in_required" }, 401, noStore);
    }
    // Every change must come from the board's own pages (CSRF); bodies are JSON, except an image
    // upload's, which is the image file itself.
    if (c.req.method !== "GET" && c.req.method !== "HEAD") {
      const origin = c.get("board").config.origin ?? new URL(c.req.url).origin;
      if (c.req.header("origin") !== origin) return c.json({ error: "forbidden" }, 403);
      const type = c.req.header("content-type") ?? "";
      const upload = c.req.method === "POST" && c.req.path === "/api/images";
      if ((c.req.method === "POST" || c.req.method === "PATCH") && !upload && !type.startsWith("application/json")) {
        return c.json({ error: "send JSON" }, 415);
      }
    }
    await next();
  });
}

export function boardFetch(app: Hono<AppEnv>, boardConfig?: BoardConfig) {
  return {
    /** Answers one request, at the board's full public path. */
    fetch: async (request: Request, platform: Platform): Promise<Response> => {
      // The one config loader, with the request as sent (see `loadBoard`). A board that can't run
      // as configured answers 500 and logs why, as an error in a route does.
      let board: Board;
      try {
        board = loadBoard(platform.inputs, request, boardConfig, platform.storageFix);
      } catch (error) {
        if (privatePath(new URL(request.url).pathname)) {
          return Response.json({ error: "app_details_unavailable" }, { status: 503, headers: PRIVATE_NO_STORE });
        }
        console.error(error);
        return new Response("Internal Server Error", { status: 500 });
      }
      const { basePath, origin } = board.config;
      if (board.oidc && new URL(request.url).origin !== origin)
        return new Response(null, { status: 404, headers: noStore });
      const routed = underBasePath(request, basePath);
      if (routed instanceof Response) return routed;
      if (board.oidc) {
        const unavailable = () =>
          Response.json({ error: "board_storage_unavailable" }, { status: 503, headers: noStore });
        try {
          if (!(await board.oidc.storage.bindFresh(board.oidc.binding))) return unavailable();
        } catch {
          return unavailable();
        }
      }
      return withBasePath(await app.fetch(routed, { ...platform, board }), basePath);
    },
  };
}
