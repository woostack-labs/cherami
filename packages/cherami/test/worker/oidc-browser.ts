// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { env } from "cloudflare:test";
import type { createWorker } from "../../src/worker/factory";
import { OIDC_BOARD, OIDC_ISSUER } from "../fixtures/oidc-board";

const ctx = { waitUntil: () => {}, passThroughOnException: () => {}, props: {} } as unknown as ExecutionContext;

export const location = (response: Response) => response.headers.get("location")!;
export const cookies = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");

/** A browser on the stand-in provider's board, whose client secret is in `secretEnv`. */
export function oidcBrowser(worker: ReturnType<typeof createWorker>, secretEnv: string) {
  const bindings = { ...env, [secretEnv]: OIDC_BOARD.secret };
  const send = (target: string, cookie = "") =>
    worker.fetch!(new Request(target, { headers: { cookie } }) as never, bindings, ctx);
  /** Signs in as someone (fixtures/oidc-issuer.ts) at the provider, as far as the board lets it: its last answer. */
  async function signIn(person = "rowan") {
    const started = await send(`${OIDC_BOARD.url}/api/auth/start`);
    if (!location(started).startsWith(OIDC_ISSUER)) return started;
    const form = await (await fetch(location(started))).text();
    const transaction = /name="transaction" value="([^"]+)"/.exec(form)![1]!;
    const body = new URLSearchParams({ transaction, person });
    const chosen = await fetch(`${OIDC_ISSUER}/authorize`, { method: "POST", body, redirect: "manual" });
    return send(location(chosen), cookies(started));
  }
  return { send, signIn };
}
