// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { createClient, type Client } from "@libsql/client";
import { generateKeyPairSync } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkBoard, PROBLEMS, type CheckOptions } from "../../src/cli/check";
import { libsqlTarget, migrate } from "../../src/cli/migrate";
import type { CheramiConfig } from "../../src/config/types";
import { createHandler } from "../../src/worker/handler";
import { libsqlDatabase } from "../../src/worker/libsql";
import { OIDC_BOARD, OIDC_ELSEWHERE, OIDC_ISSUER } from "../fixtures/oidc-board";
import { fixtureIssuer } from "../fixtures/oidc-issuer";

const { url, callback, clientId, secret } = OIDC_BOARD;
const board = (oidc: Partial<NonNullable<CheramiConfig["oidc"]>> = {}): CheramiConfig => ({
  url,
  name: "Reading Room",
  oidc: {
    freshBoard: true,
    environment: "test",
    mode: "standalone",
    issuer: OIDC_ISSUER,
    clientId,
    clientSecretEnv: "BOARD_OIDC_CLIENT_SECRET",
    approvedSubjects: ["rowan-001"],
    ...oidc,
  } as NonNullable<CheramiConfig["oidc"]>,
});
const DISCOVERY = "/.well-known/openid-configuration";

let clients: Client[] = [];
afterEach(() => {
  for (const client of clients) client.close();
  clients = [];
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

interface Setup {
  config?: CheramiConfig;
  /** Changes to the provider's discovery document. */
  metadata?: Record<string, unknown>;
  /** Answers one of the provider's addresses instead of it. */
  answers?: Record<string, () => Response | Promise<Response>>;
  /** Answers the provider's key address, given its real key. */
  keys?: (key: Record<string, unknown>) => Response;
  options?: Partial<CheckOptions>;
}

/** Checks a board with `config`, and what the provider got. */
async function run({ config = board(), metadata = {}, answers = {}, keys, options }: Setup = {}) {
  const client = createClient({ url: ":memory:" });
  clients.push(client);
  await migrate(libsqlTarget(client), "src/worker/d1/migrations");
  const shell = "<!doctype html><html><head></head><body></body></html>";
  const handler = createHandler(config, {
    database: libsqlDatabase(client),
    assets: { fetch: async () => new Response(shell, { headers: { "content-type": "text/html" } }) },
    env: { BOARD_OIDC_CLIENT_SECRET: secret },
  });
  const provider = await fixtureIssuer(OIDC_ISSUER, { [clientId]: { callback, secret, auth: "basic" } });
  const requests: Request[] = [];
  const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    const { origin, pathname } = new URL(request.url);
    if (origin === new URL(url).origin) return handler(request);
    requests.push(request);
    if (origin !== OIDC_ISSUER) throw new TypeError("fetch failed", { cause: { code: "ENOTFOUND" } });
    if (answers[pathname]) return answers[pathname]();
    const response = await provider.fetch(request);
    if (pathname === "/keys" && keys) return keys(((await response.json()) as { keys: [object] }).keys[0] as never);
    return pathname === DISCOVERY ? Response.json({ ...((await response.json()) as object), ...metadata }) : response;
  };
  const steps = await checkBoard({ url, config, ...options }, { fetch: fetchImpl as typeof fetch });
  /** Whether the board signs Rowan in with this provider. */
  const signsIn = async () => {
    vi.stubGlobal("fetch", fetchImpl);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const started = await handler(new Request(`${url}/api/auth/start`));
    const target = started.headers.get("location")!;
    if (!target.startsWith(OIDC_ISSUER)) return false;
    const headers = { cookie: started.headers.get("set-cookie")!.split(";")[0]! };
    const finished = await handler(new Request(provider.authorize(new URL(target), "rowan"), { headers }));
    return finished.headers.get("location") === `${url}/`;
  };
  const failures = steps.filter(({ status }) => status === "fail").map(({ problem, detail }) => [problem, detail]);
  return { steps, failures, requests, client, signsIn };
}

describe("cherami check on an OpenID Connect board", () => {
  it("passes a right provider, reading only its discovery document and keys, and writes nothing", async () => {
    const { steps, requests, client } = await run();
    expect(steps.map(({ status, title }) => `${status} ${title}`)).toEqual([
      `pass The board answers at ${url}`,
      "pass Its url setting is this address",
      "pass Its database is migrated",
      "pass Sign-in is configured",
      "pass The provider has what the board needs",
      "pass The provider's keys can verify its ID tokens",
      "skip Signing in",
    ]);
    expect(requests.map((request) => `${request.method} ${request.url}`)).toEqual([
      `GET ${OIDC_ISSUER}${DISCOVERY}`,
      `GET ${OIDC_ISSUER}/keys`,
    ]);
    for (const request of requests) expect(request.headers.has("authorization")).toBe(false);
    for (const table of ["users", "sessions", "oidc_transactions"]) {
      expect((await client.execute(`SELECT * FROM ${table}`)).rows).toEqual([]);
    }
  });

  it("says what it can't test, with the exact redirect URL", async () => {
    const { detail } = (await run()).steps.at(-1)!;
    for (const part of ["client ID and secret", callback, "who has access", "the board's server can reach"]) {
      expect(detail).toContain(part);
    }
  });

  const { providerIssuer, providerDiscovery, providerUnreachable, providerRedirects } = PROBLEMS;
  const { providerEndpoints, providerUnsupported, providerClientAuth, providerKeys } = PROBLEMS;
  const redirect = () => new Response(null, { status: 302, headers: { location: `${OIDC_ELSEWHERE}/x?y=1` } });
  const cases: [name: string, setup: Setup, problem: { problem: string }, detail: string][] = [
    [
      "another issuer",
      { metadata: { issuer: OIDC_ELSEWHERE } },
      providerIssuer,
      `the provider's issuer is ${OIDC_ELSEWHERE}`,
    ],
    [
      "an issuer with only a slash more",
      { metadata: { issuer: `${OIDC_ISSUER}/` } },
      providerIssuer,
      `the provider's issuer is ${OIDC_ISSUER}/`,
    ],
    [
      "no discovery document",
      { answers: { [DISCOVERY]: () => new Response(null, { status: 404 }) } },
      providerDiscovery,
      "HTTP 404",
    ],
    [
      "a web page instead",
      { answers: { [DISCOVERY]: () => new Response("<html>") } },
      providerDiscovery,
      "it's text/plain, not JSON",
    ],
    ["an unreachable provider", { config: board({ issuer: OIDC_ELSEWHERE }) }, providerUnreachable, "ENOTFOUND"],
    ...[DISCOVERY, "/keys"].map((path): (typeof cases)[number] => [
      `no answer in time from ${path}`,
      { answers: { [path]: () => Promise.reject(new DOMException("aborted", "TimeoutError")) } },
      providerUnreachable,
      `${path === "/keys" ? `${OIDC_ISSUER}/keys: ` : ""}no answer within 8 seconds`,
    ]),
    [
      "a discovery address that redirects",
      { answers: { [DISCOVERY]: redirect } },
      providerRedirects,
      `HTTP 302 to ${OIDC_ELSEWHERE}/x`,
    ],
    [
      "a key address that redirects",
      { answers: { "/keys": redirect } },
      providerRedirects,
      `HTTP 302 to ${OIDC_ELSEWHERE}/x`,
    ],
    [
      "endpoints on another origin",
      { metadata: { token_endpoint: `${OIDC_ELSEWHERE}/token`, jwks_uri: undefined } },
      providerEndpoints,
      `token_endpoint is ${OIDC_ELSEWHERE}/token, jwks_uri is missing`,
    ],
    [
      "no S256",
      { metadata: { code_challenge_methods_supported: ["plain"] } },
      providerUnsupported,
      "code_challenge_methods_supported doesn't list S256",
    ],
    [
      "no authorization code flow",
      { metadata: { response_types_supported: ["id_token"] } },
      providerUnsupported,
      "response_types_supported doesn't list code",
    ],
    [
      "ID tokens without a public key",
      { metadata: { id_token_signing_alg_values_supported: ["HS256"] } },
      providerUnsupported,
      "id_token_signing_alg_values_supported lists no public-key algorithm",
    ],
    [
      "ID tokens signed only with ML-DSA, which Workers can't verify",
      { metadata: { id_token_signing_alg_values_supported: ["ML-DSA-44", "ML-DSA-65", "ML-DSA-87"] } },
      providerUnsupported,
      "id_token_signing_alg_values_supported lists no public-key algorithm",
    ],
    [
      "no confidential clients",
      { metadata: { token_endpoint_auth_methods_supported: ["none"] } },
      providerUnsupported,
      "token_endpoint_auth_methods_supported lists neither client_secret_basic nor client_secret_post",
    ],
    [
      "another way to send the secret",
      { metadata: { token_endpoint_auth_methods_supported: ["client_secret_post"] } },
      providerClientAuth,
      "the board uses client_secret_basic, and the provider lists client_secret_post",
    ],
    [
      "no key for its tokens",
      { metadata: { id_token_signing_alg_values_supported: ["ES256"] } },
      providerKeys,
      "no key for ES256",
    ],
  ];
  it.each(cases)("names %s", async (_name, setup, { problem }, detail) => {
    const { steps, failures } = await run(setup);
    expect(failures).toEqual([[problem, detail]]);
    expect(steps.at(-1)).toMatchObject({ status: "skip", title: "Signing in" });
  });

  const { n, e } = generateKeyPairSync("rsa", { modulusLength: 1024 }).publicKey.export({ format: "jwk" });
  const served = (type: string) => (key: object) =>
    new Response(JSON.stringify({ keys: [key] }), { headers: { "content-type": type } });
  const odd: [name: string, works: boolean, setup: Setup][] = [
    ["keys served as text/plain", true, { keys: served("text/plain") }],
    ["keys served as application/octet-stream", true, { keys: served("application/octet-stream") }],
    ["key_ops null", true, { keys: (key) => Response.json({ keys: [{ ...key, key_ops: null }] }) }],
    ["key_ops as a string", true, { keys: (key) => Response.json({ keys: [{ ...key, key_ops: "verify" }] }) }],
    ["key_ops as a number", false, { keys: (key) => Response.json({ keys: [{ ...key, key_ops: 5 }] }) }],
    ["key_ops without verify", false, { keys: (key) => Response.json({ keys: [{ ...key, key_ops: ["sign"] }] }) }],
    ["an unusable key first", true, { keys: (key) => Response.json({ keys: [{ kty: "EC", key_ops: 5 }, key] }) }],
    ["a key for encryption", false, { keys: (key) => Response.json({ keys: [{ ...key, use: "enc" }] }) }],
    ["a key without its modulus", false, { keys: ({ n: _n, ...key }) => Response.json({ keys: [key] }) }],
    ["a 1024-bit key", false, { keys: (key) => Response.json({ keys: [{ ...key, n, e }] }) }],
    ["an entry that isn't a key", false, { keys: (key) => Response.json({ keys: [key, null] }) }],
    ["a key set that is null", false, { keys: () => Response.json(null) }],
    ["a key set without keys", false, { keys: () => Response.json({ keys: {} }) }],
    ["a web page for the key set", false, { keys: () => new Response("<html>") }],
    ["algorithms as a string", true, { metadata: { id_token_signing_alg_values_supported: "ES256" } }],
    ["algorithms null", true, { metadata: { id_token_signing_alg_values_supported: null } }],
    ["no algorithm in the list", false, { metadata: { id_token_signing_alg_values_supported: [null, ["RS256"]] } }],
    ["the other lists as strings", true, { metadata: { response_types_supported: "code", grant_types_supported: 5 } }],
    ["PKCE methods as a string", true, { metadata: { code_challenge_methods_supported: "S256" } }],
    ["PKCE methods as a number", false, { metadata: { code_challenge_methods_supported: 5 } }],
    ["the key address in a list", false, { metadata: { jwks_uri: [`${OIDC_ISSUER}/keys`] } }],
    ["the token address in a list", false, { metadata: { token_endpoint: [`${OIDC_ISSUER}/token`] } }],
    ["an address that is an object", false, { metadata: { authorization_endpoint: {} } }],
    ["an issuer that isn't a URL", false, { metadata: { issuer: "login" } }],
    ["an issuer that is a number", false, { metadata: { issuer: 5 } }],
    ["a discovery document that is a list", false, { answers: { [DISCOVERY]: () => Response.json([]) } }],
  ];
  it.each(odd)("agrees with a sign-in on the board: %s", async (_name, works, setup) => {
    const { steps, failures, signsIn } = await run(setup);
    expect(steps.at(-1)).toMatchObject({ title: "Signing in" });
    expect({ check: failures.length === 0, board: await signsIn() }).toEqual({ check: works, board: works });
  });

  it("names an issuer that isn't a URL, and what came instead of the keys", async () => {
    expect((await run({ metadata: { issuer: "login" } })).failures).toEqual([
      [providerIssuer.problem, "the provider's issuer is login"],
    ]);
    const page = () => new Response("<html>", { headers: { "content-type": "text/html" } });
    expect((await run({ keys: page })).failures).toEqual([[providerKeys.problem, "it's text/html, not JSON"]]);
  });

  it("accepts endpoints the config allows and the way it sends the secret", async () => {
    const { failures } = await run({
      config: board({ endpointOrigins: [OIDC_ELSEWHERE], clientAuth: "client_secret_post" }),
      metadata: {
        token_endpoint: `${OIDC_ELSEWHERE}/token`,
        token_endpoint_auth_methods_supported: ["client_secret_post"],
      },
    });
    expect(failures).toEqual([]);
  });

  it("skips the provider without this board's own config", async () => {
    const step = async (config: CheramiConfig | undefined) =>
      (await run({ options: { config } })).steps.find(({ title }) => title === "The provider has what the board needs");
    expect(await step(undefined)).toMatchObject({ status: "skip", detail: expect.stringContaining("--config") });
    expect(await step({ ...board(), url: "https://localhost:8787" })).toMatchObject({
      status: "skip",
      detail: expect.stringContaining("the config here is for https://localhost:8787"),
    });
  });
});
