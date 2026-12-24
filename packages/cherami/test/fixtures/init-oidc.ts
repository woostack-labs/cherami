// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { init, type InitOptions } from "../../src/cli/init.ts";
import { OIDC_BOARD, OIDC_ISSUER } from "./oidc-board.ts";

const { url, clientId } = OIDC_BOARD;
const board = { name: "Mossbell", url, oidcIssuer: OIDC_ISSUER, oidcClientId: clientId };

/** The stand-in provider's board, set up by `cherami init` in each access mode: as options, and as replies. */
export const OIDC_INIT = {
  standalone: {
    given: { ...board, oidcSubjects: ["rowan-001"] },
    replies: ["Mossbell", "", url, OIDC_ISSUER, clientId, "", "rowan-001"],
  },
  "app-linked": {
    given: { ...board, oidcClaim: "mossbell_feedback_eligible" },
    replies: ["Mossbell", "1", url, OIDC_ISSUER, clientId, "2", "mossbell_feedback_eligible"],
  },
} satisfies Record<string, { given: InitOptions["given"]; replies: string[] }>;
export type OidcMode = keyof typeof OIDC_INIT;

/** Runs `cherami init` in a new folder that has `cherami` installed, with options or by answering its questions. */
export async function initFolder(mode: OidcMode, by: "options" | "questions") {
  const dir = mkdtempSync(join(tmpdir(), "cherami-init-oidc-"));
  writeFileSync(join(dir, "package.json"), "{}");
  mkdirSync(join(dir, "node_modules"));
  symlinkSync(fileURLToPath(new URL("../..", import.meta.url)), join(dir, "node_modules", "cherami"), "dir");
  const replies = [...OIDC_INIT[mode].replies];
  const asked: string[] = [];
  const logs: string[] = [];
  await init({
    cwd: dir,
    force: false,
    log: (message) => logs.push(message),
    version: "9.9.9",
    ...(by === "options"
      ? { given: OIDC_INIT[mode].given, yes: true, ask: null }
      : { given: {}, yes: false, ask: async (question: string) => (asked.push(question), replies.shift()!) }),
  });
  const read = (path: string) => readFileSync(join(dir, path), "utf8");
  return {
    dir,
    asked,
    config: read("cherami.config.ts"),
    output: logs.join("\n"),
    read,
    remove: () => rmSync(dir, { recursive: true, force: true }),
  };
}

/** Serves the configs init writes to the Worker tests, as `virtual:init-config/<mode>`. */
export function initConfigs() {
  const file = (mode: string) => fileURLToPath(new URL(`init-${mode}.config.ts`, import.meta.url));
  return {
    name: "init-configs",
    enforce: "pre" as const,
    resolveId: (id: string) => (id.startsWith("virtual:init-config/") ? file(id.split("/")[1]!) : undefined),
    async load(id: string) {
      const mode = (Object.keys(OIDC_INIT) as OidcMode[]).find((name) => id === file(name));
      if (!mode) return undefined;
      const folder = await initFolder(mode, "options");
      folder.remove();
      return folder.config;
    },
  };
}
