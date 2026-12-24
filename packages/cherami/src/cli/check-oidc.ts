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
/** The public-key algorithms the board's OpenID client verifies ID tokens with, and the curve each needs. */
const ALGORITHM = /^(RS|PS|ES)(256|384|512)$|^Ed(DSA|25519)$/;
const KEY_TYPE: Record<string, string> = { RS: "RSA", PS: "RSA", ES: "EC", Ed: "OKP" };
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
  return [otherwise, response.status === 200 ? "it isn't JSON" : `HTTP ${response.status}`];
}

/** Names why the board's OpenID client couldn't read the discovery document. */
function discoveryFailure(error: unknown): Failure {
  const { code, cause } = error as { code?: unknown; cause?: unknown };
  if (cause instanceof Response) return answerFailure(cause, "providerDiscovery");
  if (code === "OAUTH_JSON_ATTRIBUTE_COMPARISON_FAILED") {
    return ["providerIssuer", `the provider's issuer is ${(cause as { body: { issuer: string } }).body.issuer}`];
  }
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

/** The algorithms the provider signs ID tokens with that the board accepts: RS256 when it doesn't say. */
const algorithms = (metadata: Readonly<client.ServerMetadata>) =>
  (metadata.id_token_signing_alg_values_supported ?? ["RS256"]).filter((alg) => ALGORITHM.test(alg));

/** Whether the board's OpenID client would verify a token signed with `alg` with this key. */
const verifies = (key: JsonWebKey & { use?: string }, alg: string) =>
  key.kty === KEY_TYPE[alg.slice(0, 2)] &&
  (key.alg === undefined || key.alg === alg) &&
  (key.use === undefined || key.use === "sig") &&
  (key.key_ops === undefined || key.key_ops.includes("verify")) &&
  (CURVE[alg] === undefined || key.crv === CURVE[alg]);

/** Why the board couldn't verify the provider's ID tokens with its key set; null when it can. */
async function keysFailure(
  config: OidcConfig,
  metadata: Readonly<client.ServerMetadata>,
  fetchImpl: typeof fetch,
): Promise<Failure | null> {
  let response: Response;
  let set: { keys?: unknown } | null;
  try {
    response = await providerFetch(config, fetchImpl)(metadata.jwks_uri!, {
      method: "GET",
      headers: { accept: "application/json, application/jwk-set+json" },
      body: undefined,
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT),
    });
    const type = response.headers.get("content-type")?.split(";")[0]!.trim().toLowerCase();
    if (response.status !== 200 || (type !== "application/json" && type !== "application/jwk-set+json")) {
      return answerFailure(response, "providerKeys");
    }
    set = (await response.json().catch(() => null)) as typeof set;
  } catch (error) {
    return ["providerUnreachable", `${short(metadata.jwks_uri!)}: ${reason(error, TIMEOUT)}`];
  }
  const algs = algorithms(metadata);
  const usable =
    Array.isArray(set?.keys) &&
    set.keys.some((key: unknown) => typeof key === "object" && key !== null && algs.some((alg) => verifies(key, alg)));
  return usable ? null : ["providerKeys", `no key for ${algs.join(", ")}`];
}
