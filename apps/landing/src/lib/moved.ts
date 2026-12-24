// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
// Where old docs addresses lead now. The build checks that every target exists.

/** Pages that have moved. The Worker redirects them, and the browser keeps the `#…` part. */
export const MOVED_PAGES: Record<string, string> = {
  "/docs/explanation/sign-in/": "/docs/reference/sign-in/",
};

const HANDOFFS = "/docs/guides/signed-handoffs/";
const KEY_PAIR = "/docs/guides/key-pair/";
const PROBLEMS = "/docs/reference/sign-in-errors/";
const SIGN_IN = "/docs/reference/sign-in/";
const EVENTS = "/docs/reference/webhooks/";

/** Sections that have moved, by the page that had them. That page sends the browser on. */
export const MOVED_ANCHORS: Record<string, Record<string, string>> = {
  "/docs/guides/sign-in/": {
    "decide-who-can-use-the-board": "/docs/guides/openid-connect/#1-decide-who-has-access",
    "register-and-configure": "/docs/guides/openid-connect/#2-register-the-board",
    "check-sign-in": "/docs/guides/openid-connect/#4-check-it",
    "legacy-app-signed-handoffs": HANDOFFS,
    "1-make-the-secret": `${HANDOFFS}#1-share-a-secret`,
    "2-install-the-helpers-in-your-app": `${HANDOFFS}#2-add-the-route`,
    "3-add-the-sign-in-route": `${HANDOFFS}#2-add-the-route`,
    "4-point-the-board-at-your-app": `${HANDOFFS}#3-point-the-board-at-it`,
    "sign-people-in-automatically": `${HANDOFFS}#sign-people-in-automatically`,
    "build-the-route-yourself": `${HANDOFFS}#build-the-route-yourself`,
    "rotate-the-secret": `${HANDOFFS}#change-the-secret`,
    "mount-the-board-in-your-own-worker": "/docs/guides/own-worker/",
    "mount-the-board-in-your-own-worker-with-a-key-pair": "/docs/guides/own-worker/#with-a-key-pair",
    "1-create-a-signing-key": `${KEY_PAIR}#1-make-the-key`,
    "2-publish-the-public-key": `${KEY_PAIR}#2-publish-the-public-half`,
    "3-sign-with-the-key": KEY_PAIR,
    "4-point-the-board-at-your-key-set": `${KEY_PAIR}#3-point-the-board-at-it`,
    "rotate-the-signing-key": `${KEY_PAIR}#change-the-key`,
    "move-from-a-key-pair-to-the-secret": `${KEY_PAIR}#move-back-to-a-shared-secret`,
    troubleshooting: PROBLEMS,
    "what-cherami-check-reports": `${PROBLEMS}#what-cherami-check-reports`,
    "please-sign-in-again": `${PROBLEMS}#please-sign-in-again`,
    "the-board-doesnt-start": `${PROBLEMS}#the-board-doesnt-start`,
    "sign-in-isnt-available-right-now": `${PROBLEMS}#sign-in-isnt-available-right-now`,
    "back-on-the-board-still-signed-out-with-no-message": `${PROBLEMS}#no-message`,
    "opening-the-board-shows-your-apps-login-screen": `${PROBLEMS}#no-message`,
    "signed-in-to-your-app-but-the-board-opens-signed-out": `${PROBLEMS}#no-message`,
    "signed-in-then-signed-out-after-a-reload-on-localhost": `${PROBLEMS}#no-message`,
    "your-app-answers-not-a-sign-in-from-the-feedback-board": `${PROBLEMS}#no-message`,
    "errors-from-cheramihost": `${PROBLEMS}#errors-from-cheramihost`,
  },
  "/docs/guides/native-app/": { troubleshooting: `${PROBLEMS}#launch-links` },
  "/docs/guides/path/": { "in-your-apps-own-worker": "/docs/guides/own-worker/#on-a-path-of-your-apps-hostname" },
  "/docs/guides/webhooks/": {
    events: `${EVENTS}#events`,
    "what-an-event-holds": `${EVENTS}#body`,
    delivery: `${EVENTS}#delivery`,
    errors: `${EVENTS}#errors-from-the-board`,
  },
  "/docs/quick-start/": {
    "legacy-signed-handoff-tutorial": HANDOFFS,
    "5-add-lanterns-sign-in-route": `${HANDOFFS}#2-add-the-route`,
    "7-deploy": "/docs/guides/cloudflare/",
  },
  "/docs/reference/adapters/": {
    errors: "/docs/reference/adapters/#errors-to-throw",
    jwtauth: "/docs/reference/adapters/#built-in-adapters",
    s3storage: "/docs/reference/adapters/#built-in-adapters",
    vercelblobstorage: "/docs/reference/adapters/#built-in-adapters",
    postgresdatabase: "/docs/reference/adapters/#built-in-adapters",
    "contract-suite": "/docs/reference/adapters/#contract-suites",
  },
  "/docs/reference/configuration/": {
    "provider-sign-in-for-new-web-boards": "/docs/reference/configuration/#openid-connect",
    "legacy-app-signed-handoffs": "/docs/reference/configuration/#signed-handoffs",
  },
  // From the page that is now this one.
  "/docs/reference/sign-in/": {
    "the-trade-off": `${SIGN_IN}#launch-links`,
    "the-token": `${SIGN_IN}#the-handoff-token`,
    "why-a-fragment-and-a-post": `${SIGN_IN}#the-handoff-token`,
    "the-secret-or-a-key-pair": `${SIGN_IN}#the-handoff-token`,
    "keys-and-caching": `${SIGN_IN}#the-handoff-token`,
  },
};
