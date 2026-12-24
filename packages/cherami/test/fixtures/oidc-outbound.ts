// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { Response as WorkerResponse, type Request as WorkerRequest } from "miniflare";
import { fixtureIssuer } from "./oidc-issuer.ts";
import { OIDC_BOARD, OIDC_ELSEWHERE, OIDC_ISSUER } from "./oidc-board.ts";

/**
 * What the Worker tests' `fetch` reaches (vitest.config.ts): the stand-in provider, outside the
 * Worker, so requests and redirects go through the runtime's own fetch. `/redirect?from=<path>`
 * makes the provider redirect that path to another origin. That origin would answer as the provider
 * does, and lists what it got at `/requests`.
 */
export async function oidcOutbound() {
  const { clientId, secret, callback } = OIDC_BOARD;
  const provider = await fixtureIssuer(OIDC_ISSUER, { [clientId]: { callback, secret, auth: "basic" } });
  let redirected: string | null = null;
  let elsewhere: string[] = [];

  async function answer(request: Request): Promise<Response> {
    const { origin, pathname, search, searchParams } = new URL(request.url);
    if (origin === OIDC_ELSEWHERE) {
      if (pathname === "/requests") return Response.json(elsewhere);
      elsewhere.push(pathname);
      return provider.fetch(new Request(`${OIDC_ISSUER}${pathname}${search}`, request));
    }
    if (origin !== OIDC_ISSUER) return new Response(null, { status: 502 });
    if (pathname === "/redirect") {
      redirected = searchParams.get("from");
      elsewhere = [];
      return new Response(null, { status: 204 });
    }
    // 307 keeps the method and body: followed, it would send on the code and the client secret.
    if (pathname === redirected) return Response.redirect(`${OIDC_ELSEWHERE}${pathname}`, 307);
    return provider.fetch(request);
  }

  return async ({ url, method, headers, body }: WorkerRequest) => {
    const text = body ? await new Response(body as ReadableStream).text() : null;
    const response = await answer(new Request(url, { method, headers: [...headers], body: text }));
    const { status } = response;
    return new WorkerResponse(response.body && (await response.text()), { status, headers: [...response.headers] });
  };
}
