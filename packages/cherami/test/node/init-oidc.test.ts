// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { createClient } from "@libsql/client";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../../src/cli/build";
import { collectAnswers, type InitOptions } from "../../src/cli/init";
import { libsqlTarget, migrate } from "../../src/cli/migrate";
import { createHandler } from "../../src/worker/handler";
import { libsqlDatabase } from "../../src/worker/libsql";
import { OIDC_BOARD, OIDC_ISSUER } from "../fixtures/oidc-board";
import { fixtureIssuer } from "../fixtures/oidc-issuer";
import { initFolder, OIDC_INIT } from "../fixtures/init-oidc";

const { url, callback, clientId, secret } = OIDC_BOARD;
const answer = (options: Partial<InitOptions>) =>
  collectAnswers({ cwd: "", given: {}, yes: true, force: false, ask: null, log: () => {}, version: "", ...options });
const { standalone } = OIDC_INIT;

const undo: (() => void)[] = [];
afterEach(() => undo.splice(0).forEach((run) => run()));
async function folder(...args: Parameters<typeof initFolder>) {
  const made = await initFolder(...args);
  undo.push(made.remove);
  return made;
}

describe("cherami init with OpenID Connect", () => {
  for (const mode of ["standalone", "app-linked"] as const) {
    it(`writes the same ${mode} board from options and from questions`, async () => {
      const [options, questions] = [await folder(mode, "options"), await folder(mode, "questions")];
      expect(questions.config).toBe(options.config);
      expect(questions.output).toBe(options.output);
      expect(questions.asked).toHaveLength(OIDC_INIT[mode].replies.length);
      expect(questions.asked[1]).toMatch(
        /\n {2}1\. OpenID Connect.*Recommended[^]*\n {2}2\. Signed handoffs[^]*\n {2}3\. /,
      );
      expect(questions.asked.join("\n")).not.toMatch(/secret/i);
    });

    it(`writes a ${mode} board that signs people in on Node`, async () => {
      const { dir } = await folder(mode, "options");
      const sql = createClient({ url: ":memory:" });
      undo.push(() => sql.close());
      await migrate(libsqlTarget(sql), "src/worker/d1/migrations");
      const board = createHandler(await loadConfig(join(dir, "cherami.config.ts")), {
        database: libsqlDatabase(sql),
        assets: { fetch: async () => new Response("home") },
        env: { BOARD_OIDC_CLIENT_SECRET: secret },
      });
      const provider = await fixtureIssuer(OIDC_ISSUER, { [clientId]: { callback, secret, auth: "basic" } });
      vi.stubGlobal("fetch", (target: URL, options: RequestInit) => provider.fetch(new Request(target, options)));
      undo.push(() => vi.unstubAllGlobals());
      const signIn = async (person: "rowan" | "eli") => {
        const started = await board(new Request(`${url}/api/auth/start`));
        const back = provider.authorize(new URL(started.headers.get("location")!), person);
        const cookie = started.headers.get("set-cookie")!.split(";")[0]!;
        return (await board(new Request(back, { headers: { cookie } }))).headers.get("location");
      };
      expect(await signIn("rowan")).toBe(`${url}/`);
      expect(await signIn("eli")).toBe(`${url}/?cherami_sign_in=denied`);
    });
  }

  it("names the secret, never writes one, and says what to register and where the secret goes", async () => {
    const { dir, config, output, read } = await folder("app-linked", "options");
    expect(config).toContain(`clientSecretEnv: "BOARD_OIDC_CLIENT_SECRET",`);
    expect(config).not.toContain("backLink");
    expect(existsSync(join(dir, ".dev.vars"))).toBe(false);
    expect(output).toContain(`\n       ${callback}\n`);
    expect(output).toContain("mossbell_feedback_eligible in the ID token");
    expect(output).toContain("client secret in .dev.vars, which .gitignore keeps out of git");
    expect(output).toContain("pnpm exec wrangler secret put BOARD_OIDC_CLIENT_SECRET");
    expect(output).not.toContain("CHERAMI_SECRET");
    expect(JSON.parse(read("package.json")).scripts.dev).toMatch(/&& wrangler dev --local-protocol https$/);
    spawnSync("git", ["init", "-q"], { cwd: dir });
    expect(spawnSync("git", ["check-ignore", "-q", ".dev.vars"], { cwd: dir }).status).toBe(0);
  });

  it("takes a local https address by default, and keeps --app-url as the back link", async () => {
    const { url: _url, ...given } = standalone.given;
    const answers = await answer({ given: { ...given, appUrl: "https://mossbell.example" } });
    expect(answers).toMatchObject({
      url: "https://localhost:8787",
      appUrl: "https://mossbell.example",
      oidc: { environment: "local" },
    });
  });

  it("keeps each subject as given: commas are part of it", async () => {
    const oidcSubjects = ["uid=maya,ou=people", "rowan-001"];
    const { oidc } = await answer({ given: { ...standalone.given, oidcSubjects } });
    expect(oidc).toMatchObject({ approvedSubjects: oidcSubjects });
  });

  it("asks again for a choice that isn't there, and doesn't offer OpenID Connect beside a signed-handoff option", async () => {
    const replies = ["yes", "4", "3", "", "https://lantern.example"];
    const ask = async () => replies.shift()!;
    expect(await answer({ given: { name: "Lantern" }, yes: false, ask })).toMatchObject({ signIn: null });
    expect(replies).toEqual([]);
    const given = { name: "Lantern", url: "https://a.example", appUrl: "https://b.example", admins: ["maya"] };
    const { signIn, oidc } = await answer({ given, yes: false, ask: async () => "" });
    expect(signIn?.adminUserIds).toEqual(["maya"]);
    expect(oidc).toBeUndefined();
  });

  it("refuses what the config refuses, in the same words", async () => {
    const refused = (given: InitOptions["given"], message: string) =>
      expect(answer({ given: { ...standalone.given, ...given } })).rejects.toThrow(`cherami init: ${message}`);
    await refused({ url: "http://localhost:8787" }, "invalid OIDC configuration (HTTPS board URL required)");
    await refused({ oidcIssuer: "http://login.example" }, "invalid OIDC configuration (issuer)");
    await refused({ oidcClientId: " " }, "invalid OIDC configuration (clientId)");
    await refused({ oidcSubjects: [""] }, "invalid OIDC configuration (approvedSubjects)");
    await refused({ oidcSubjects: undefined, oidcClaim: "" }, "invalid OIDC configuration (eligibilityClaim)");
    const mixed = "OIDC cannot be combined with legacy sign-in or private app drafts; leave out";
    await refused({ signIn: true, issuer: "x" }, `${mixed} --sign-in, --issuer`);
    await refused({ signIn: false }, `${mixed} --no-sign-in`);
    await refused({ oidcClaim: "eligible" }, "pass --oidc-approved-subject or --oidc-eligibility-claim, not both");
    await refused(
      { oidcClientId: undefined, oidcSubjects: undefined },
      "--oidc-client-id, --oidc-approved-subject or --oidc-eligibility-claim have no default",
    );
  });
});
