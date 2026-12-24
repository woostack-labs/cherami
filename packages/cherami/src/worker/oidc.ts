// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import * as client from "openid-client";
import { OIDC_CALLBACK, isOidcSubject } from "../config/oidc";
import type { BoardConfig } from "../config/types";
import type { VerifiedUser } from "./auth";
import type { OidcStorage } from "./oidc-storage";
import { withoutNul } from "./posts";
import { sha256 } from "./session";

type Config = NonNullable<BoardConfig["oidc"]>;

export interface BoardOidc {
  config: Config;
  storage: OidcStorage;
  binding: string;
  callback: string;
  cookieTag(): Promise<string>;
  discover(): Promise<client.Configuration>;
}

export function boardOidc(
  board: BoardConfig,
  storage: OidcStorage | undefined,
  env?: Record<string, unknown>,
): BoardOidc | null {
  const config = board.oidc;
  if (!config) return null;
  if (
    !storage ||
    [storage.binding, storage.bindFresh, storage.claimLegacy, storage.begin, storage.claim].some(
      (method) => typeof method !== "function",
    )
  ) {
    throw new Error("cherami: database adapter does not support OIDC");
  }
  const secret = env?.[config.clientSecretEnv];
  if (typeof secret !== "string" || !secret.trim()) throw new Error("cherami: missing protected OIDC client secret");
  const issuer = new URL(config.issuer);
  const origins = new Set([issuer.origin, ...(config.endpointOrigins ?? [])]);
  const trusted = (target: string | URL | undefined) => {
    if (!target) throw new Error("cherami: missing OIDC endpoint");
    const url = new URL(target);
    if (url.protocol !== "https:" || url.username || url.password || url.hash || !origins.has(url.origin)) {
      throw new Error("cherami: OIDC endpoint is outside trusted origins");
    }
    return url;
  };

  const binding = JSON.stringify([
    "oidc-v1",
    config.mode,
    config.environment,
    board.url,
    config.issuer,
    config.clientId,
  ]);
  let cookieTag: Promise<string> | undefined;
  return {
    config,
    storage,
    binding,
    callback: `${board.url}${OIDC_CALLBACK}`,
    // Cookies don't distinguish ports. The name must distinguish board bindings as well as paths.
    cookieTag: () => (cookieTag ??= sha256(binding).then((hex) => hex.slice(0, 32))),
    async discover() {
      const auth =
        config.clientAuth === "client_secret_post" ? client.ClientSecretPost(secret) : client.ClientSecretBasic(secret);
      const result = await client.discovery(issuer, config.clientId, undefined, auth, {
        timeout: 8,
        execute: [client.enableNonRepudiationChecks],
        [client.customFetch]: (url, { body, ...options }) => {
          if (body !== undefined && !(body instanceof URLSearchParams)) {
            throw new Error("cherami: unexpected OIDC request body");
          }
          // A redirect isn't followed, and the client accepts only a 200, so it ends the sign-in. "error"
          // would throw on Workers before compatibility date 2026-12-22.
          return fetch(trusted(url), { ...options, ...(body ? { body } : {}), redirect: "manual" });
        },
      });
      const metadata = result.serverMetadata();
      // Enforce an exact issuer even for providers for which the library supports issuer templates.
      if (metadata.issuer !== config.issuer || !metadata.supportsPKCE("S256")) {
        throw new Error("cherami: OIDC provider must advertise the configured issuer and S256");
      }
      trusted(metadata.authorization_endpoint);
      trusted(metadata.jwks_uri);
      trusted(metadata.token_endpoint);
      return result;
    },
  };
}

export function oidcUser(config: Config, claims: client.IDToken): VerifiedUser | null {
  // Don't accept a token shared with other clients as a client-scoped access assertion.
  const audience = typeof claims.aud === "string" ? [claims.aud] : claims.aud;
  if (
    claims.iss !== config.issuer ||
    audience.length !== 1 ||
    audience[0] !== config.clientId ||
    (claims.azp !== undefined && claims.azp !== config.clientId) ||
    !isOidcSubject(claims.sub)
  )
    return null;
  if (
    config.mode === "app-linked" &&
    (!Object.hasOwn(claims, config.eligibilityClaim) || claims[config.eligibilityClaim] !== true)
  )
    return null;
  if (config.mode === "standalone" && !config.approvedSubjects.includes(claims.sub)) return null;
  const name = typeof claims.name === "string" ? withoutNul(claims.name).trim().slice(0, 120) : "";
  return { hostUserId: JSON.stringify(["oidc", claims.iss, claims.sub]), displayName: name || "Board member" };
}

export function oidcSubject(config: Config, hostUserId: string): string | null {
  try {
    const value: unknown = JSON.parse(hostUserId);
    if (
      Array.isArray(value) &&
      value.length === 3 &&
      value[0] === "oidc" &&
      value[1] === config.issuer &&
      isOidcSubject(value[2])
    ) {
      return value[2];
    }
  } catch {
    // A legacy ID is not a board identity in this mode.
  }
  return null;
}
