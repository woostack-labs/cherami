// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
// `cherami check` on an OpenID Connect board: reads the provider's discovery document and keys with
// the board's own code, from the settings in the board's cherami.config.ts. It signs nobody in, never
// reads the client secret, and sends the board and the provider nothing but reads.
import * as client from "openid-client";
import type { BoardLocation } from "../config/location.ts";
import { OIDC_CALLBACK, type OidcConfig } from "../config/oidc.ts";
import { configLocation } from "../config/resolve.ts";
import type { CheramiConfig } from "../config/types.ts";
import { providerFetch, providerProblems, readProvider } from "../worker/oidc-provider.ts";
import { reason, short, type Problem } from "./check.ts";

interface Report {
  pass: (title: string, detail?: string) => void;
  skip: (title: string, detail: string) => void;
  fail: (title: string, problem: Problem, detail?: string) => void;
}
type Failure = [problem: Problem, detail: string];

/** As long as the board waits for the provider. */
const TIMEOUT = 8_000;
/** The public-key algorithms the board's OpenID client verifies ID tokens with, and the key and curve each needs. */
const ALGORITHM = /^(RS|PS|ES)(256|384|512)$|^Ed(DSA|25519)$|^ML-DSA-(44|65|87)$/;
const KEY_TYPE: Record<string, string> = { RS: "RSA", PS: "RSA", ES: "EC", Ed: "OKP", ML: "AKP" };
const CURVE: Record<string, string> = {
  ES256: "P-256",
  ES384: "P-384",
  ES512: "P-521",
  EdDSA: "Ed25519",
  Ed25519: "Ed25519",
};

/** Checks the provider in the board's own config, then says what only a sign-in can test. */
export async function checkProvider(
  board: BoardLocation,
  config: CheramiConfig | undefined,
  fetchImpl: typeof fetch,
  { pass, skip, fail }: Report,
) {
  const discovery = "The provider has what the board needs";
  const keys = "The provider's keys can verify its ID tokens";
  const url = config?.oidc && configLocation(config)?.url;
  if (!config?.oidc) {
    skip(discovery, "no oidc in a cherami.config.ts here; run this in the board's folder, or pass --config");
  } else if (url !== board.url) {
    skip(discovery, `the config here is for ${url}; pass this board's own with --config`);
  } else {
    const { oidc } = config;
    const provider = await readProvider(oidc, client.None(), fetchImpl).catch(discoveryFailure);
    if (Array.isArray(provider)) fail(discovery, ...provider);
    else {
      const problems = [
        ...providerProblems(oidc, provider).map(({ problem, detail }): Failure => [problem, detail]),
        ...unsupported(oidc, provider.serverMetadata()),
      ];
      for (const problem of problems) fail(discovery, ...problem);
      if (problems.length === 0) {
        pass(discovery, `${oidc.issuer}, from the config here`);
        const failure = await keysFailure(oidc, provider.serverMetadata(), fetchImpl);
        if (failure) fail(keys, ...failure);
        else pass(keys);
      }
    }
  }
  skip(
    "Signing in",
    `this can't test the client ID and secret, whether ${board.url}${OIDC_CALLBACK} is registered as the redirect URL, who has access, or whether the board's server can reach the provider, because it ran on this computer; sign in from the board to test them`,
  );
}

/** Why an answer isn't the JSON the board asked for. */
function answerFailure(response: Response, otherwise: Problem): Failure {
  const location = response.headers.get("location");
  if (response.status >= 300 && response.status < 400) {
    return ["providerRedirects", `HTTP ${response.status}${location ? ` to ${short(location)}` : ""}`];
  }
  if (response.status !== 200) return [otherwise, `HTTP ${response.status}`];
  const type = response.headers.get("content-type")?.split(";")[0]!.trim().toLowerCase();
  return [otherwise, !type || type.endsWith("json") ? "it isn't JSON" : `it's ${type}, not JSON`];
}

/** Names why the board's OpenID client couldn't read the discovery document. */
function discoveryFailure(error: unknown): Failure {
  const { code, cause, input } = error as { code?: unknown; cause?: unknown; input?: unknown };
  if (cause instanceof Response) return answerFailure(cause, "providerDiscovery");
  if (code === "OAUTH_JSON_ATTRIBUTE_COMPARISON_FAILED") {
    return ["providerIssuer", `the provider's issuer is ${(cause as { body: { issuer: string } }).body.issuer}`];
  }
  if (code === "ERR_INVALID_URL") return ["providerIssuer", `the provider's issuer is ${input}`];
  if (code === "OAUTH_PARSE_ERROR" || code === "OAUTH_INVALID_RESPONSE") {
    return ["providerDiscovery", "the answer isn't a discovery document"];
  }
  return ["providerUnreachable", reason(error, TIMEOUT)];
}

/** What sign-in needs beyond the board's own rules, where the provider says what it supports. */
function unsupported(config: OidcConfig, metadata: Readonly<client.ServerMetadata>): Failure[] {
  const failures: Failure[] = [];
  const lacks = (name: keyof client.ServerMetadata, value: string) => {
    const list = metadata[name];
    return Array.isArray(list) && !list.includes(value);
  };
  if (lacks("response_types_supported", "code")) {
    failures.push(["providerUnsupported", "response_types_supported doesn't list code"]);
  }
  if (lacks("grant_types_supported", "authorization_code")) {
    failures.push(["providerUnsupported", "grant_types_supported doesn't list authorization_code"]);
  }
  if (algorithms(metadata).length === 0) {
    failures.push(["providerUnsupported", "id_token_signing_alg_values_supported lists no public-key algorithm"]);
  }
  const auth = config.clientAuth ?? "client_secret_basic";
  const other = auth === "client_secret_basic" ? "client_secret_post" : "client_secret_basic";
  if (lacks("token_endpoint_auth_methods_supported", auth)) {
    failures.push(
      lacks("token_endpoint_auth_methods_supported", other)
        ? ["providerUnsupported", `token_endpoint_auth_methods_supported lists neither ${auth} nor ${other}`]
        : ["providerClientAuth", `the board uses ${auth}, and the provider lists ${other}`],
    );
  }
  return failures;
}

/** The algorithms the provider signs ID tokens with that the board accepts: RS256 when it doesn't list any. */
const algorithms = ({ id_token_signing_alg_values_supported: list }: Readonly<client.ServerMetadata>) =>
  (Array.isArray(list) ? list : ["RS256"]).filter((alg) => typeof alg === "string" && ALGORITHM.test(alg));

/** Whether the board's OpenID client would verify a token signed with `alg` with this key, which can hold any JSON. */
async function verifies({ ext: _ext, key_ops, use, ...key }: Record<string, unknown>, alg: string) {
  if (
    key.kty !== KEY_TYPE[alg.slice(0, 2)] ||
    (key.alg !== undefined && key.alg !== alg) ||
    (use !== undefined && use !== "sig") ||
    (CURVE[alg] !== undefined && key.crv !== CURVE[alg])
  ) {
    return false;
  }
  // The client takes null as no list, and stops on anything without `includes`.
  const listed = Array.isArray(key_ops) || typeof key_ops === "string";
  if (key_ops !== undefined && key_ops !== null && !(listed && key_ops.includes("verify"))) return false;
  const hash = `SHA-${alg.slice(-3)}`;
  const algorithm = {
    RS: { name: "RSASSA-PKCS1-v1_5", hash },
    PS: { name: "RSA-PSS", hash },
    ES: { name: "ECDSA", namedCurve: CURVE[alg]! },
    Ed: "Ed25519",
  }[alg.slice(0, 2)];
  try {
    const imported = await crypto.subtle.importKey("jwk", key, algorithm ?? alg, true, ["verify"]);
    return !((imported.algorithm as RsaKeyAlgorithm).modulusLength < 2048);
  } catch {
    return false;
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Why the board couldn't verify the provider's ID tokens with its key set; null when it can. */
async function keysFailure(
  config: OidcConfig,
  metadata: Readonly<client.ServerMetadata>,
  fetchImpl: typeof fetch,
): Promise<Failure | null> {
  let response: Response;
  let body: string;
  try {
    response = await providerFetch(config, fetchImpl)(metadata.jwks_uri!, {
      method: "GET",
      headers: { accept: "application/json, application/jwk-set+json" },
      body: undefined,
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (response.status !== 200) return answerFailure(response, "providerKeys");
    body = await response.text();
  } catch (error) {
    return ["providerUnreachable", `${short(metadata.jwks_uri!)}: ${reason(error, TIMEOUT)}`];
  }
  let set: unknown;
  try {
    set = JSON.parse(body);
  } catch {
    return answerFailure(response, "providerKeys");
  }
  // One entry that isn't an object, and the board refuses the whole set.
  if (!isObject(set) || !Array.isArray(set.keys) || !set.keys.every(isObject)) {
    return ["providerKeys", "it isn't a key set"];
  }
  const algs = algorithms(metadata);
  for (const key of set.keys) for (const alg of algs) if (await verifies(key, alg)) return null;
  return ["providerKeys", `no key for ${algs.join(", ")}`];
}
