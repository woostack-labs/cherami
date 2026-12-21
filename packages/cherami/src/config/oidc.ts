// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import type { BoardLocation } from "./location.ts";

export const OIDC_START = "/api/auth/start";
export const OIDC_CALLBACK = "/api/auth/callback";
export const OIDC_NOTICE_PARAM = "cherami_sign_in";

export type OidcConfig = {
  /** A dedicated, empty board database, never shared with another runtime or environment. */
  freshBoard: true;
  /** A stable name for this environment, such as production or staging. */
  environment: string;
  /** The provider's exact HTTPS issuer identifier from its discovery document. */
  issuer: string;
  clientId: string;
  /** Name of the protected server setting, never the secret itself. */
  clientSecretEnv: string;
  clientAuth?: "client_secret_basic" | "client_secret_post";
  /** Additional trusted HTTPS origins for this issuer's authorize, token and key endpoints. */
  endpointOrigins?: string[];
  /** Admin grants are additional to (and never a substitute for) board access. */
  adminSubjects?: string[];
} & (
  | { mode: "app-linked"; appName: string; eligibilityClaim: string }
  | { mode: "standalone"; approvedSubjects: string[] }
);

export function isOidcSubject(value: unknown): value is string {
  // OIDC subjects are opaque, case-sensitive ASCII strings of at most 255 characters.
  return typeof value === "string" && /^[\x20-\x7e]{1,255}$/.test(value) && value.trim().length > 0;
}

function httpsUrl(value: unknown): URL | null {
  if (typeof value !== "string" || /[?#\\]/.test(value) || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password) return null;
  return value === url.href || value === url.origin ? url : null;
}

export function resolveOidc(config: OidcConfig, location: BoardLocation | null): OidcConfig {
  const fail = (key: string): never => {
    throw new Error(`cherami: invalid OIDC configuration (${key})`);
  };
  if (!location?.url.startsWith("https://")) fail("HTTPS board URL required");
  if (config.freshBoard !== true) fail("freshBoard must be true for an isolated new store");
  if (typeof config.environment !== "string" || !/^[\w-]{1,64}$/.test(config.environment)) fail("environment");
  if (!httpsUrl(config.issuer)) fail("issuer");
  if (typeof config.clientId !== "string" || !config.clientId.trim() || config.clientId.length > 512) fail("clientId");
  if (typeof config.clientSecretEnv !== "string" || !/^[A-Z_][A-Z0-9_]*$/.test(config.clientSecretEnv)) {
    fail("clientSecretEnv");
  }
  if (
    config.clientAuth !== undefined &&
    config.clientAuth !== "client_secret_basic" &&
    config.clientAuth !== "client_secret_post"
  ) {
    fail("clientAuth");
  }
  if (config.endpointOrigins !== undefined) {
    if (
      !Array.isArray(config.endpointOrigins) ||
      config.endpointOrigins.some((value) => typeof value !== "string" || httpsUrl(value)?.origin !== value)
    ) {
      fail("endpointOrigins");
    }
  }
  const validSubjects = (subjects: unknown) => Array.isArray(subjects) && subjects.every(isOidcSubject);
  if (config.adminSubjects !== undefined && !validSubjects(config.adminSubjects)) fail("adminSubjects");
  if (config.mode === "app-linked") {
    if (typeof config.appName !== "string" || !config.appName.trim()) fail("appName");
    if (
      typeof config.eligibilityClaim !== "string" ||
      !config.eligibilityClaim.trim() ||
      config.eligibilityClaim.length > 256
    ) {
      fail("eligibilityClaim");
    }
  } else if (config.mode === "standalone") {
    if (!validSubjects(config.approvedSubjects) || !config.approvedSubjects.length) fail("approvedSubjects");
    if (config.adminSubjects?.some((sub) => !config.approvedSubjects.includes(sub)))
      fail("adminSubjects must also be approved");
  } else {
    fail("mode");
  }
  return config;
}
