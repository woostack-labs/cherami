// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
/** The Worker tests' OpenID Connect board and its stand-in provider, on both sides of the runtime. */
export const OIDC_ISSUER = "https://issuer.example.test";
export const OIDC_ELSEWHERE = "https://elsewhere.example.test";
const url = "https://board.example.test/feedback";
export const OIDC_BOARD = {
  url,
  callback: `${url}/api/auth/callback`,
  clientId: "mossbell-web",
  secret: "local-fixture-secret",
};
