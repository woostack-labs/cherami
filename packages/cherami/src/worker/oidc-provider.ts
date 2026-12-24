// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
// How the board reads its OpenID Connect provider, and what it refuses there. The board does this at
// every sign-in, and `cherami check` from the command line, without the client secret.
import * as client from "openid-client";
import type { OidcConfig } from "../config/oidc.ts";

/** An address the board may use: https, on the issuer's origin or one in `endpointOrigins`. Null for any other. */
function trusted(config: OidcConfig, target: string | URL | undefined): URL | null {
  // A discovery document can hold any JSON here, whatever the type says.
  if (!(typeof target === "string" || target instanceof URL) || !URL.canParse(target)) return null;
  const url = new URL(target);
  const origins = [new URL(config.issuer).origin, ...(config.endpointOrigins ?? [])];
  if (url.protocol !== "https:" || url.username || url.password || url.hash || !origins.includes(url.origin)) {
    return null;
  }
  return url;
}

/** Fetches from the provider: trusted addresses only, and a redirect is an answer, never followed. */
export const providerFetch =
  (config: OidcConfig, fetchImpl: typeof fetch = fetch): client.CustomFetch =>
  (target, { body, ...options }) => {
    if (body !== undefined && !(body instanceof URLSearchParams)) {
      throw new Error("cherami: unexpected OIDC request body");
    }
    const url = trusted(config, target);
    if (!url) throw new Error("cherami: OIDC endpoint is outside trusted origins");
    // The client accepts only a 200, so a redirect ends the sign-in. "error" would throw on Workers
    // before compatibility date 2026-12-22.
    return fetchImpl(url, { ...options, ...(body ? { body } : {}), redirect: "manual" });
  };

/** Reads the provider's discovery document. The caller refuses it if it has any `providerProblems`. */
export const readProvider = (config: OidcConfig, auth: client.ClientAuth, fetchImpl?: typeof fetch) =>
  client.discovery(new URL(config.issuer), config.clientId, undefined, auth, {
    timeout: 8,
    execute: [client.enableNonRepudiationChecks],
    [client.customFetch]: providerFetch(config, fetchImpl),
  });

/** What the board refuses in a discovery document, as `cherami check` names it. Empty when it's fine. */
export function providerProblems(config: OidcConfig, provider: client.Configuration) {
  const metadata = provider.serverMetadata();
  const problems: { problem: "providerIssuer" | "providerUnsupported" | "providerEndpoints"; detail: string }[] = [];
  // Exact, even for providers for which the library supports issuer templates.
  if (metadata.issuer !== config.issuer) {
    problems.push({ problem: "providerIssuer", detail: `the provider's issuer is ${metadata.issuer}` });
  }
  const pkce: unknown = metadata.code_challenge_methods_supported;
  if (!(Array.isArray(pkce) || typeof pkce === "string") || !metadata.supportsPKCE("S256")) {
    problems.push({ problem: "providerUnsupported", detail: "code_challenge_methods_supported doesn't list S256" });
  }
  const refused = (["authorization_endpoint", "token_endpoint", "jwks_uri"] as const)
    .filter((name) => !trusted(config, metadata[name]))
    .map((name) => `${name} is ${metadata[name] ?? "missing"}`);
  if (refused.length > 0) problems.push({ problem: "providerEndpoints", detail: refused.join(", ") });
  return problems;
}
