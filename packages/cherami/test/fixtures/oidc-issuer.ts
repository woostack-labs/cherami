// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { calculatePKCECodeChallenge } from "openid-client";

export const PEOPLE = {
  rowan: { sub: "rowan-001", name: "Rowan Vale", email: "reader@example.test", mossbell_feedback_eligible: true },
  jamie: { sub: "jamie-002", name: "Jamie Lin", email: "reader@example.test", mossbell_feedback_eligible: true },
  eli: { sub: "eli-003", name: "Eli Park", email: "eli@example.test", mossbell_feedback_eligible: false },
  missing: { sub: "missing-004", name: "Missing Claim", email: "missing@example.test" },
};

type Person = keyof typeof PEOPLE;
type Registration = { callback: string; secret: string; auth: "basic" | "post" };
type Invalid = "issuer" | "audience" | "multi-audience" | "nonce" | "signature" | "expiry" | "pkce";

/** A strictly local issuer for testing the board's real client, not a provider setup example. */
export async function fixtureIssuer(issuer: string, registrations: Record<string, Registration>) {
  const signing = await generateKeyPair("RS256");
  const wrongSigning = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(signing.publicKey)), kid: "fixture", alg: "RS256", use: "sig" };
  const codes = new Map<string, { authorization: URL; person: Person; invalid?: Invalid | undefined }>();
  const forms = new Map<string, URL>();
  let exchanges = 0;

  function authorize(authorization: URL, person: Person | "cancel", invalid?: Invalid) {
    const id = authorization.searchParams.get("client_id");
    const registration = id && registrations[id];
    if (
      !registration ||
      registration.callback !== authorization.searchParams.get("redirect_uri") ||
      authorization.searchParams.get("code_challenge_method") !== "S256" ||
      !authorization.searchParams.get("code_challenge") ||
      !authorization.searchParams.get("nonce") ||
      !authorization.searchParams.get("scope")?.split(" ").includes("openid")
    )
      throw new Error("Fixture registration mismatch");
    const callback = new URL(registration.callback);
    callback.searchParams.set("state", authorization.searchParams.get("state")!);
    callback.searchParams.set("iss", issuer);
    if (person === "cancel") {
      callback.searchParams.set("error", "access_denied");
    } else {
      const code = crypto.randomUUID();
      codes.set(code, { authorization, person, invalid });
      callback.searchParams.set("code", code);
    }
    return callback;
  }

  return {
    authorize,
    url: issuer,
    exchanges: () => exchanges,
    async fetch(request: Request): Promise<Response> {
      const url = new URL(request.url);
      if (url.pathname === "/.well-known/openid-configuration") {
        return Response.json({
          issuer,
          authorization_endpoint: `${issuer}/authorize`,
          token_endpoint: `${issuer}/token`,
          jwks_uri: `${issuer}/keys`,
          response_types_supported: ["code"],
          grant_types_supported: ["authorization_code"],
          subject_types_supported: ["public"],
          id_token_signing_alg_values_supported: ["RS256"],
          authorization_response_iss_parameter_supported: true,
          code_challenge_methods_supported: ["S256"],
          token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post"],
        });
      }
      if (url.pathname === "/keys") return Response.json({ keys: [jwk] });
      if (url.pathname === "/authorize" && request.method === "GET") {
        const id = crypto.randomUUID();
        forms.set(id, url);
        return new Response(
          `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Local sign-in fixture</title><h1>Sign in with your provider</h1>
          <form action="/authorize" method="post"><input type="hidden" name="transaction" value="${id}">
          <button name="person" value="rowan">Continue as Rowan Vale</button>
          <button name="person" value="jamie">Continue as Jamie Lin</button>
          <button name="person" value="eli">Continue as Eli Park</button>
          <button name="person" value="cancel">Cancel sign-in</button></form></html>`,
          { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
        );
      }
      if (url.pathname === "/authorize" && request.method === "POST") {
        const body = new URLSearchParams(await request.text());
        const id = body.get("transaction") ?? "";
        const authorization = forms.get(id);
        forms.delete(id);
        const person = body.get("person");
        if (!authorization || !person || (person !== "cancel" && !Object.hasOwn(PEOPLE, person)))
          return new Response(null, { status: 400 });
        return Response.redirect(authorize(authorization, person as Person | "cancel"), 303);
      }
      if (url.pathname === "/token" && request.method === "POST") {
        ++exchanges;
        const form = new URLSearchParams(await request.text());
        const code = form.get("code") ?? "";
        const issued = codes.get(code);
        codes.delete(code);
        const clientId = issued?.authorization.searchParams.get("client_id");
        const registration = clientId && registrations[clientId];
        if (!clientId || !registration || !issued) return Response.json({ error: "invalid_grant" }, { status: 400 });
        const [scheme, encoded] = (request.headers.get("authorization") ?? "").split(" ");
        const [user, pass] = scheme === "Basic" && encoded ? atob(encoded).split(":") : [];
        const basic = new URLSearchParams(`id=${user}&secret=${pass}`);
        const authOK =
          registration.auth === "basic"
            ? basic.get("id") === clientId && basic.get("secret") === registration.secret
            : form.get("client_id") === clientId && form.get("client_secret") === registration.secret;
        const verifier = form.get("code_verifier");
        const challenge = verifier ? await calculatePKCECodeChallenge(verifier) : null;
        if (
          !authOK ||
          issued.invalid === "pkce" ||
          challenge !== issued.authorization.searchParams.get("code_challenge") ||
          form.get("redirect_uri") !== registration.callback ||
          form.get("grant_type") !== "authorization_code"
        ) {
          return Response.json({ error: "invalid_grant" }, { status: 400 });
        }
        const invalid = issued.invalid;
        const token = await new SignJWT({
          ...PEOPLE[issued.person],
          nonce: invalid === "nonce" ? "wrong-nonce" : issued.authorization.searchParams.get("nonce"),
        })
          .setProtectedHeader({ alg: "RS256", kid: "fixture" })
          .setIssuer(invalid === "issuer" ? "https://other-issuer.example.test" : issuer)
          .setAudience(
            invalid === "audience"
              ? "wrong-client"
              : invalid === "multi-audience"
                ? [clientId, "wrong-client"]
                : clientId,
          )
          .setIssuedAt()
          .setExpirationTime(invalid === "expiry" ? Date.now() / 1000 - 600 : "2m")
          .sign(invalid === "signature" ? wrongSigning.privateKey : signing.privateKey);
        return Response.json({ access_token: "fixture-unused", token_type: "Bearer", id_token: token });
      }
      return new Response(null, { status: 404 });
    },
  };
}
