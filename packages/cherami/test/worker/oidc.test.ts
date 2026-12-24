// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createWorker } from "../../src/worker/factory";
import { OIDC_BOARD, OIDC_ELSEWHERE, OIDC_ISSUER } from "../fixtures/oidc-board";
import { cookies, location, oidcBrowser } from "./oidc-browser";

// OpenID Connect sign-in in the Workers runtime, at the compatibility date `cherami init` writes and
// through the runtime's own fetch. The provider is outside the Worker: test/fixtures/oidc-outbound.ts.
const { url, clientId } = OIDC_BOARD;
const worker = createWorker({
  url,
  name: "Mossbell",
  label: "Feedback",
  oidc: {
    freshBoard: true,
    environment: "test",
    mode: "app-linked",
    appName: "Mossbell",
    issuer: OIDC_ISSUER,
    clientId,
    clientSecretEnv: "BOARD_OIDC_SECRET",
    eligibilityClaim: "mossbell_feedback_eligible",
  },
});
const { send, signIn } = oidcBrowser(worker, "BOARD_OIDC_SECRET");
const redirectFrom = (path: string) => fetch(`${OIDC_ISSUER}/redirect?from=${path}`);

let log: ReturnType<typeof vi.spyOn>;
beforeEach(async () => {
  log = vi.spyOn(console, "error").mockImplementation(() => {});
  await redirectFrom("");
});
afterEach(() => log.mockRestore());

describe("OIDC sign-in on Workers", () => {
  it("signs in at the compatibility date cherami init writes", async () => {
    const finished = await signIn();
    expect(log.mock.calls).toEqual([]);
    expect(location(finished)).toBe(`${url}/`);
    expect(await (await send(`${url}/api/session`, cookies(finished))).json()).toEqual({
      viewer: { id: 1, displayName: "Rowan Vale", admin: false },
    });
  });

  it("ends a session 30 days after sign-in however often it's used, and then asks the provider again", async () => {
    const finished = await signIn();
    const signedInAt = Date.now();
    const cookie = cookies(finished);
    const viewer = { id: 1, displayName: "Rowan Vale", admin: false };
    const clock = vi.spyOn(Date, "now");
    try {
      for (let day = 1; day <= 31; day++) {
        clock.mockReturnValue(signedInAt + day * 86_400_000);
        const visit = await send(`${url}/api/session`, cookie);
        expect(await visit.json()).toEqual({ viewer: day < 30 ? viewer : null });
        expect(visit.headers.get("set-cookie")).toBeNull();
      }
      expect((await send(`${url}/api/posts`, cookie)).status).toBe(401);
    } finally {
      clock.mockRestore();
    }
    const again = await signIn();
    expect(await (await send(`${url}/api/session`, cookies(again))).json()).toEqual({ viewer });
  });

  it.each([
    ["discovery", "/.well-known/openid-configuration", "discovery"],
    ["token", "/token", "exchange"],
    ["key", "/keys", "exchange"],
  ])("refuses a redirect from the provider's %s address and never follows it", async (_name, path, step) => {
    await redirectFrom(path);
    const refused = await signIn();
    expect(location(refused)).toBe(`${url}/?cherami_sign_in=unavailable`);
    expect(cookies(refused)).not.toContain("cherami_session");
    expect(await (await fetch(`${OIDC_ELSEWHERE}/requests`)).json()).toEqual([]);
    expect(log.mock.calls).toEqual([[`cherami: sign-in unavailable (${step}: OAUTH_RESPONSE_IS_NOT_CONFORM)`]]);
  });
});
