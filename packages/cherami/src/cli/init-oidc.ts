// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
// `cherami init` for a board that signs people in with OpenID Connect: the config's `oidc` section
// and what's left to do at the provider. The client secret is never asked for, printed or written.
import type { BoardLocation } from "../config/location.ts";
import { OIDC_CALLBACK, resolveOidc, type OidcConfig } from "../config/oidc.ts";
import type { Question } from "./init.ts";

/** Where the board reads the client secret: the name in `oidc.clientSecretEnv`. */
export const CLIENT_SECRET = "BOARD_OIDC_CLIENT_SECRET";

/** The `dev` script of an OpenID Connect board, which answers only over https. */
export const OIDC_DEV_SCRIPT = "wrangler d1 migrations apply DB --local && wrangler dev --local-protocol https";

export const isOidc = (answers: Record<string, string>) => answers.signIn === "oidc";

/** Only what the board can't run without. */
export const OIDC_QUESTIONS: Question[] = [
  {
    key: "oidcIssuer",
    flag: "--oidc-issuer",
    prompt: "The provider's exact issuer, from its documentation (oidc.issuer), such as https://login.example.com",
    when: isOidc,
  },
  {
    key: "oidcClientId",
    flag: "--oidc-client-id",
    prompt: "The board's client ID at the provider (oidc.clientId)",
    when: isOidc,
  },
  {
    key: "oidcMode",
    flag: "--oidc-approved-subject or --oidc-eligibility-claim",
    prompt: "Who has access to the board?",
    choices: [
      { answer: "standalone", text: "The people you list" },
      { answer: "app-linked", text: "Whoever the provider says may use your app, with a claim in the ID token" },
    ],
    fallback: (_answers, asking) => (asking ? "standalone" : undefined),
    when: isOidc,
  },
  {
    key: "oidcSubject",
    flag: "--oidc-approved-subject",
    prompt: "The provider's exact ID (sub) for the first person with access; add more to oidc.approvedSubjects later",
    when: (answers) => isOidc(answers) && answers.oidcMode === "standalone",
  },
  {
    key: "oidcClaim",
    flag: "--oidc-eligibility-claim",
    prompt: "The claim that is true for whoever has access (oidc.eligibilityClaim)",
    when: (answers) => isOidc(answers) && answers.oidcMode === "app-linked",
  },
];

export interface OidcAnswers {
  issuer: string;
  clientId: string;
  /** Who has access: the people listed, or whoever the provider gives this claim. */
  access: { approvedSubjects: string[] } | { eligibilityClaim: string };
}

/** The `oidc` section for the answers, refused as the config refuses it. */
export function oidcConfig(answers: OidcAnswers, name: string, location: BoardLocation, local: boolean): OidcConfig {
  const { issuer, clientId, access } = answers;
  const shared = {
    freshBoard: true as const,
    environment: local ? "local" : "production",
    issuer,
    clientId,
    clientSecretEnv: CLIENT_SECRET,
  };
  return resolveOidc(
    "eligibilityClaim" in access
      ? { ...shared, mode: "app-linked", appName: name, ...access }
      : { ...shared, mode: "standalone", ...access },
    location,
  );
}

/** The `oidc` section's lines in cherami.config.ts. */
export function oidcLines(oidc: OidcConfig): string {
  const str = (value: string) => JSON.stringify(value);
  return [
    "  oidc: {",
    "    // Needs a new, empty database. The first request ties it to this url, environment, mode, issuer",
    "    // and client, which can't change on it after that.",
    "    freshBoard: true,",
    `    environment: ${str(oidc.environment)},`,
    `    mode: ${str(oidc.mode)},`,
    `    issuer: ${str(oidc.issuer)},`,
    `    clientId: ${str(oidc.clientId)},`,
    "    // The name of the setting that holds the client secret, never the secret itself.",
    `    clientSecretEnv: ${str(oidc.clientSecretEnv)},`,
    ...(oidc.mode === "app-linked"
      ? [
          `    appName: ${str(oidc.appName)},`,
          "    // The ID token claim that must be true for someone to have access.",
          `    eligibilityClaim: ${str(oidc.eligibilityClaim)},`,
        ]
      : [
          "    // Everyone with access, by the provider's ID for them (sub).",
          `    approvedSubjects: [${oidc.approvedSubjects.map(str).join(", ")}],`,
        ]),
    "  },",
    "",
  ].join("\n");
}

/** The steps before a deploy: the provider's side, the secret and a local run. */
export function oidcSteps(oidc: OidcConfig, location: BoardLocation, local: boolean, devVars: string): string[] {
  return [
    `  1. At your provider, make the client ${oidc.clientId} a confidential web client with exactly this redirect URL:`,
    `       ${location.url}${OIDC_CALLBACK}`,
    ...(oidc.mode === "app-linked"
      ? [
          `     Have the provider put the claim ${oidc.eligibilityClaim} in the ID token, true for whoever may use ${oidc.appName}.`,
        ]
      : []),
    `  2. Put the client secret in ${devVars}, which .gitignore keeps out of git. Never put it in cherami.config.ts:`,
    `       ${CLIENT_SECRET}=<the client secret>`,
    "  3. Run the board locally. This applies the migrations to a local database, then starts wrangler dev.",
    "     The browser warns about its certificate, which is only for your computer:",
    "       pnpm dev",
    ...(local ? [] : [`     You see the board's sign-in page there, but signing in works only at ${location.url}.`]),
  ];
}

/** What the deploy of an OpenID Connect board needs besides its database and route. */
export const oidcDeployLines = (local: boolean): string[] => [
  ...(local
    ? [
        "     - Set oidc.environment to production, and register the deployed board's redirect URL at your provider:",
        `       its url plus ${OIDC_CALLBACK}.`,
      ]
    : []),
  "     - Give the board its client secret. The command asks for it:",
  `         pnpm exec wrangler secret put ${CLIENT_SECRET}`,
  "       Without it, the deployed board answers 500 to every request.",
];
