// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import appLinked from "virtual:init-config/app-linked";
import standalone from "virtual:init-config/standalone";
import { createWorker } from "../../src/worker/factory";
import { OIDC_BOARD } from "../fixtures/oidc-board";
import { cookies, location, oidcBrowser } from "./oidc-browser";

// The cherami.config.ts that `cherami init` writes (test/fixtures/init-oidc.ts), as it is, on Workers.
const { url } = OIDC_BOARD;

describe("a board cherami init set up with OpenID Connect, on Workers", () => {
  // Each mode needs a new, empty database.
  beforeEach(async () => {
    await env.DB.batch(
      ["DELETE FROM sessions", "DELETE FROM users", "UPDATE cherami_auth_store SET binding = NULL"].map((sql) =>
        env.DB.prepare(sql),
      ),
    );
  });

  it.each([
    ["standalone", standalone],
    ["app-linked", appLinked],
  ])("signs in who has access, and nobody else (%s)", async (_mode, config) => {
    const { send, signIn } = oidcBrowser(createWorker(config), "BOARD_OIDC_CLIENT_SECRET");
    const finished = await signIn();
    expect(location(finished)).toBe(`${url}/`);
    expect(await (await send(`${url}/api/session`, cookies(finished))).json()).toEqual({
      viewer: { id: expect.any(Number), displayName: "Rowan Vale", admin: false },
    });
    expect(location(await signIn("eli"))).toBe(`${url}/?cherami_sign_in=denied`);
  });
});
