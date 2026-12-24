#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
// The `cherami` command, installed with the package:
//   cherami build [--config cherami.config.ts] [--out dist/client]
//   cherami theme <tokens.json…> --map <mapping.json> [--out theme.css]
//   cherami init [--name … --url … --oidc-issuer … | --sign-in | --no-sign-in …] [--yes] [--force]
//   cherami upgrade [--to vX.Y.Z] [--check]
//   cherami migrate [--database <url>]
//   cherami check <board url> [--secret <secret>] [--issuer <issuer>] [--config cherami.config.ts]
import { execFile, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { resolveConfig } from "../config/resolve.ts";
import { buildBoard, loadConfig } from "./build.ts";
import { checkBoard, type Step } from "./check.ts";
import { init } from "./init.ts";
import { MIGRATIONS_DIR, migrate, openDatabase } from "./migrate.ts";
import { buildTheme, contractProperties } from "./theme.ts";
import { REPOSITORY, upgrade } from "./upgrade.ts";

// In the package, this file is dist/lib/cli.js beside dist/client and dist/theme.
const packageFile = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

const USAGE = `Usage:
  cherami build [--config cherami.config.ts] [--out dist/client]
      Copies the prebuilt board UI and your brand files into --out, for Wrangler's assets.
  cherami theme <tokens.json…> --map <mapping.json> [--out theme.css]
      Writes theme.css from W3C Design Tokens and a mapping of --ca-* properties to tokens.
  cherami init [options]
      Writes a board's files into this folder: src/worker.ts, wrangler.jsonc, .gitignore,
      cherami.config.ts, theme.css and logo.svg, and dev and deploy scripts in package.json. For a
      board on the web, wrangler.jsonc gets its route: a Custom Domain for its own hostname, or zone
      routes for a path on your site.
      People sign in with OpenID Connect (the --oidc options, recommended for a new board) or with
      signed handoffs from your app (--sign-in, and what --yes takes when you don't say).
      With signed handoffs, it puts a new shared secret, CHERAMI_SECRET, in .dev.vars (kept out of
      git). It never asks for an OpenID Connect client's secret, and says where to put it.
      Asks for each answer not given as a flag:
        --name <name>            your app's name, shown in the board's header
        --url <url>              the board's address: its own host, https://feedback.example.com,
                                 or a path on your site, https://example.com/feedback
                                 (default http://localhost:8787, or https with OpenID Connect;
                                 --origin is the earlier name)
        --app-url <url>          your app's address, for the back link and sign-in (optional with
                                 OpenID Connect, and then never asked)
        --oidc-issuer <url>      oidc.issuer: the provider's exact issuer
        --oidc-client-id <id>    oidc.clientId: the board's client at the provider
        --oidc-approved-subject <sub>
                                 oidc.approvedSubjects: the provider's ID for someone with access;
                                 repeat it for each person
        --oidc-eligibility-claim <claim>
                                 oidc.eligibilityClaim, instead: the ID token claim that is true for
                                 whoever has access
        --sign-in, --no-sign-in  signed handoffs through your app, or a read-only board
        --sign-in-url <url>      host.signInUrl (default <app-url>/feedback/sign-in?return_to={returnTo})
        --jwks-url <url>         host.jwksUrl: sign in with a key pair instead of a secret (never asked)
        --issuer <issuer>        host.issuer, any string (optional; never asked)
        --admin <id>             a host user ID that may moderate; repeat it or separate with commas
        --yes, -y                take the defaults and ask nothing
        --force                  replace files that already exist
  cherami upgrade [--to vX.Y.Z] [--check]
      Installs the latest release (or --to's) with this folder's package manager and prints the
      changelog in between. Never applies migrations or deploys. --check only reports: exit
      code 0 when current, 2 when another release is available.
  cherami migrate [--database <url>]
      Applies the board's pending migrations to a Node host's database, and records them so a
      second run changes nothing. The URL defaults to DATABASE_URL: a libSQL URL (file:board.db,
      libsql://…) or a Postgres URL (postgres://…). A Turso token comes from
      DATABASE_AUTH_TOKEN, and a Postgres server's CA certificate (PEM) from DATABASE_CA_CERT. Workers
      hosts use wrangler d1 migrations apply instead.
  cherami check <board url> [--secret <secret>] [--issuer <issuer>] [--config cherami.config.ts]
      Checks the board's address and database. For OpenID Connect, run it in the board's folder:
      it also reads the provider's settings and keys, as the board does, without signing anyone in
      or using the client secret. It says what's left to test by signing in from the board.
      Signed-handoff boards only: checks the app's sign-in route, return URL and, with
      host.autoSignIn on, prompt=none. The --secret option (or CHERAMI_SECRET from the environment
      or .dev.vars) also tests sign-in and launch tokens with a throwaway user. It never posts or
      votes, and never prints the secret. The --issuer option supplies host.issuer.
      The --config option names the board's config, when it isn't cherami.config.ts here.
      Exit code 0 when every check passes or is skipped, 1 on any failure.`;

// The installed package's package.json: dist/lib/cli.js in a release, src/cli/index.ts in the workspace.
const version = () => (JSON.parse(readFileSync(packageFile("../package.json"), "utf8")) as { version: string }).version;

async function main(argv: string[]) {
  const [command, ...rest] = argv;
  if (command === "build") {
    const { values } = parseArgs({
      args: rest,
      options: {
        config: { type: "string", default: "cherami.config.ts" },
        out: { type: "string", default: "dist/client" },
      },
    });
    const result = await buildBoard({
      configPath: resolve(values.config),
      outDir: resolve(values.out),
      clientDir: packageFile("client"),
    });
    console.log(`cherami: board UI and ${result.files.length} brand file(s) written to ${values.out}`);
    return;
  }
  if (command === "theme") {
    const { values, positionals } = parseArgs({
      args: rest,
      allowPositionals: true,
      options: { map: { type: "string" }, out: { type: "string" } },
    });
    if (!values.map || positionals.length === 0)
      throw new Error(`cherami theme needs token files and --map\n\n${USAGE}`);
    const readJson = async (path: string) => JSON.parse(await readFile(resolve(path), "utf8")) as unknown;
    const css = buildTheme({
      tokens: (await Promise.all(positionals.map(readJson))) as Record<string, never>[],
      mapping: await readJson(values.map),
      contract: contractProperties(await readFile(packageFile("theme/contract.css"), "utf8")),
      sources: [...positionals, values.map].map((path) => basename(path)),
    });
    if (values.out) {
      await writeFile(resolve(values.out), css);
      console.log(`cherami: wrote ${values.out}`);
    } else {
      process.stdout.write(css);
    }
    return;
  }
  if (command === "init") {
    const { values } = parseArgs({
      args: rest,
      allowNegative: true,
      options: {
        name: { type: "string" },
        url: { type: "string" },
        origin: { type: "string" },
        "app-url": { type: "string" },
        "sign-in": { type: "boolean" },
        "oidc-issuer": { type: "string" },
        "oidc-client-id": { type: "string" },
        "oidc-approved-subject": { type: "string", multiple: true },
        "oidc-eligibility-claim": { type: "string" },
        "jwks-url": { type: "string" },
        issuer: { type: "string" },
        "sign-in-url": { type: "string" },
        admin: { type: "string", multiple: true },
        yes: { type: "boolean", short: "y", default: false },
        force: { type: "boolean", default: false },
      },
    });
    const terminal = process.stdin.isTTY && process.stdout.isTTY;
    const prompt = terminal ? createInterface({ input: process.stdin, output: process.stdout }) : null;
    try {
      await init({
        cwd: process.cwd(),
        given: {
          name: values.name,
          url: values.url,
          origin: values.origin,
          appUrl: values["app-url"],
          signIn: values["sign-in"],
          jwksUrl: values["jwks-url"],
          issuer: values.issuer,
          signInUrl: values["sign-in-url"],
          admins: values.admin,
          oidcIssuer: values["oidc-issuer"],
          oidcClientId: values["oidc-client-id"],
          oidcSubjects: values["oidc-approved-subject"],
          oidcClaim: values["oidc-eligibility-claim"],
        },
        yes: values.yes,
        force: values.force,
        ask: prompt && ((question, fallback) => prompt.question(`${question}${fallback ? ` [${fallback}]` : ""}: `)),
        log: (message) => console.log(message),
        version: version(),
      });
    } finally {
      prompt?.close();
    }
    return;
  }
  if (command === "upgrade") {
    const { values } = parseArgs({
      args: rest,
      options: { to: { type: "string" }, check: { type: "boolean", default: false } },
    });
    process.exitCode = await upgrade(
      { cwd: process.cwd(), to: values.to, check: values.check },
      {
        listTags: () =>
          new Promise((done, fail) =>
            execFile(
              "git",
              ["ls-remote", "--tags", REPOSITORY],
              { env: { ...process.env, GIT_TERMINAL_PROMPT: "0" }, timeout: 60_000 },
              (error, stdout) =>
                error
                  ? fail(new Error(`cherami upgrade: couldn't list ${REPOSITORY}'s tags: ${error.message}`))
                  : done(stdout),
            ),
          ),
        install: ([bin, ...args], cwd) =>
          new Promise((done, fail) =>
            spawn(bin!, args, { cwd, stdio: "inherit", shell: process.platform === "win32" })
              .on("error", fail)
              .on("exit", (code) =>
                code === 0 ? done() : fail(new Error(`cherami upgrade: ${bin} exited with ${code}`)),
              ),
          ),
        log: (message) => console.log(message),
      },
    );
    return;
  }
  if (command === "migrate") {
    const { values } = parseArgs({ args: rest, options: { database: { type: "string" } } });
    const url = values.database ?? process.env.DATABASE_URL;
    if (!url) throw new Error(`cherami migrate needs --database or DATABASE_URL\n\n${USAGE}`);
    const target = await openDatabase(url, process.env.DATABASE_AUTH_TOKEN);
    try {
      await migrate(target, packageFile(MIGRATIONS_DIR[target.dialect]), (message) => console.log(message));
    } finally {
      await target.close();
    }
    return;
  }
  if (command === "check") {
    const { values, positionals } = parseArgs({
      args: rest,
      allowPositionals: true,
      options: { secret: { type: "string" }, issuer: { type: "string" }, config: { type: "string" } },
    });
    const [url] = positionals;
    if (!url || positionals.length > 1) throw new Error(`cherami check needs the board's address\n\n${USAGE}`);
    // The board's own config, when the check runs in its folder: the provider, or a key pair's key set and the issuer.
    const configPath = resolve(values.config ?? "cherami.config.ts");
    const load = async () => {
      const config = await loadConfig(configPath);
      if (config.oidc) resolveConfig(config); // the provider is checked only with settings a board accepts
      return config;
    };
    const local =
      values.config !== undefined
        ? await load()
        : existsSync(configPath)
          ? await load().catch((error: unknown) => {
              console.log(
                `cherami check: couldn't read cherami.config.ts, so checking without it: ${(error as Error).message}`,
              );
              return null;
            })
          : null;
    const secret = values.secret ?? (process.env.CHERAMI_SECRET || devVarsSecret());
    console.log(`cherami check ${url}`);
    const steps = await checkBoard(
      {
        url,
        secret,
        issuer: values.issuer ?? local?.host?.issuer,
        jwksUrl: local?.host?.jwksUrl,
        algorithms: local?.host?.algorithms,
        config: local ?? undefined,
      },
      { report: (step) => console.log(formatStep(step)) },
    );
    const count = (status: Step["status"]) => steps.filter((step) => step.status === status).length;
    console.log(`\ncherami check: ${count("pass")} passed, ${count("fail")} failed, ${count("skip")} skipped`);
    if (count("fail") > 0) process.exitCode = 1;
    return;
  }
  console.log(USAGE);
  if (command !== "help" && command !== "--help" && command !== "-h") process.exitCode = 1;
}

/** CHERAMI_SECRET from .dev.vars in this folder, as `cherami init` writes it and `wrangler dev` reads it. */
function devVarsSecret(): string | undefined {
  if (!existsSync(".dev.vars")) return undefined;
  const line = /^\s*CHERAMI_SECRET\s*=\s*(.*?)\s*$/m.exec(readFileSync(".dev.vars", "utf8"))?.[1];
  return line?.replace(/^(["'])(.*)\1$/, "$2") || undefined;
}

const MARK = { pass: "pass", fail: "FAIL", skip: "skip" } as const;

/** One step as a line, and for a failure the problem and the fix under it. */
function formatStep(step: Step): string {
  const head = `  ${MARK[step.status]}  ${step.title}`;
  if (step.status !== "fail") return step.detail ? `${head} (${step.detail})` : head;
  return `${head}\n        ${step.problem}${step.detail ? ` (${step.detail})` : ""}\n        Fix: ${step.fix}`;
}

main(process.argv.slice(2)).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
