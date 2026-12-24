// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
/** A cherami.config.ts as `cherami init` writes it (test/fixtures/init-oidc.ts). */
declare module "virtual:init-config/*" {
  const config: import("../src/config/types").CheramiConfig;
  export default config;
}
