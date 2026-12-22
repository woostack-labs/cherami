// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
// pnpm build:package: the installable package in the repository's dist/, built from empty so no
// file from an earlier build (another branch's migration, say) can ship in a release.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { distProblems } from "./dist-manifest.ts";

const dist = fileURLToPath(new URL("../../../dist", import.meta.url));

function run(command: string, ...args: string[]) {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed`);
}

rmSync(dist, { recursive: true, force: true });
run("vite", "build", "--config", "vite.client.config.ts");
run("tsdown");
// The OIDC libraries are bundled; ship their upstream MIT notices with the exported code.
const oidc = import.meta.resolve("openid-client");
const oauth = createRequire(oidc).resolve("oauth4webapi");
const licenses = join(dist, "licenses");
mkdirSync(licenses, { recursive: true });
copyFileSync(new URL("../LICENSE.md", oidc), join(licenses, "openid-client.txt"));
copyFileSync(join(oauth, "../../LICENSE.md"), join(licenses, "oauth4webapi.txt"));
const problems = distProblems(dist);
if (problems.length > 0) throw new Error(`dist/ is wrong:\n  ${problems.join("\n  ")}`);
console.log("build:package: the package is in dist/");
