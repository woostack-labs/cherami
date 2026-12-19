// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
// A stand-in for the Lantern app, for local development only. Its sign-in route is cherami/host's
// signInHandler, with the secret it shares with the board (dev-secret.mjs), the way a real host's
// server would do it:
//   GET  /sign-in?return_to=…  the board's host.signInUrl: signInHandler checks return_to, sends
//                              someone signed out to /login and back, and mints the token. Asked
//                              "don't prompt" (&prompt=none, the board's automatic sign-in), it sends
//                              someone signed out straight back with "not signed in" instead
//   GET  /login?next=…         Lantern's own sign-in: pick who to be
//   POST /login                signs in to Lantern for 30 seconds, then goes back to `next`
//   GET  /open-feedback?path=… what Lantern's native app does for a Feedback button: its server makes
//                              a launch link with createLaunchUrl for whoever is signed in, and the app
//                              opens it in its in-app browser. Here, a redirect to it
//   GET  /                     links to try it
// The short Lantern session means each sign-in from the board asks who to be again.
// Root `pnpm dev` runs it with the board; alone, `pnpm --filter cherami-demo-host dev`.
import { createServer } from "node:http";
import { createFeedbackDraftLaunch, createLaunchUrl, signInHandler } from "cherami/host";
import { devSecret } from "./dev-secret.mjs";

const PORT = Number(process.env.LANTERN_PORT) || 5174; // LANTERN_PORT moves it, with LANTERN_URL on the board
const APP = `http://localhost:${PORT}`;
const BOARD = process.env.CHERAMI_ORIGIN ?? "http://localhost:5173"; // the board's `url`
const APP_DETAILS_DEMO = process.env.APP_DETAILS_DEMO === "on" && BOARD.startsWith("https://");
const DRAFTS = new Map([
  ["help", [{ label: "App build", value: "demo-42" }]],
  ["error", [{ label: "Error code", value: "DEMO-E17" }]],
  ["plain", []],
]);
const PRIVATE = { "cache-control": "private, no-store", "referrer-policy": "no-referrer" };

const USERS = [
  { id: "lantern-maya", name: "Maya R." },
  { id: "lantern-jonas", name: "Jonas P." },
  { id: "lantern-admin", name: "Ada Admin" }, // in the example config's adminUserIds
];

const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const signedInAs = (request) => {
  const id = /(?:^|;\s*)lantern_user=([\w-]+)/.exec(request.headers.get("cookie") ?? "")?.[1];
  return USERS.find((user) => user.id === id) ?? null;
};
// Lantern's own redirects stay on Lantern: `next` must be one of its URLs.
const onLantern = (value) => (value && URL.canParse(value) && new URL(value).origin === APP ? value : null);

const SECRET = process.env.CHERAMI_SECRET ?? devSecret();
const feedbackSignIn = signInHandler({
  boardUrl: BOARD,
  secret: SECRET,
  getUser: signedInAs,
  signIn: (_request, returnHere) => Response.redirect(`${APP}/login?next=${encodeURIComponent(returnHere)}`, 303),
});

function loginPage(next) {
  const options = USERS.map(
    (u, i) =>
      `<label><input type="radio" name="id" value="${u.id}" ${i === 0 ? "checked" : ""}> ${escape(u.name)}</label>`,
  ).join("<br>");
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Lantern: sign in</title>
<body style="font: 16px system-ui; max-width: 28rem; margin: 3rem auto; padding: 0 1rem">
<h1>Lantern (dev stand-in)</h1>
<p>Sign in as:</p>
<form method="post" action="/login">${options}
<input type="hidden" name="next" value="${escape(next)}">
<p><button>Sign in and go back to feedback</button></p></form>`;
}

const homePage = () => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Lantern</title>
<body style="font: 16px system-ui; max-width: 28rem; margin: 3rem auto; padding: 0 1rem">
<h1>Lantern (dev stand-in)</h1>
<p>Open the feedback board signed in, as Lantern's app would with a launch link:</p>
<ul><li><a href="/open-feedback">Feedback</a></li><li><a href="/open-feedback?path=/posts/1">The first post</a></li></ul>
${
  APP_DETAILS_DEMO
    ? `<form method="post">
  <button formaction="/open-draft/help">Feedback from Help</button>
  <button formaction="/open-draft/error">Feedback from an error screen</button>
  <button formaction="/open-draft/plain">Feedback without app details</button>
</form><p><a href="/login?next=${encodeURIComponent(APP + "/")}">Sign in to try a draft</a></p>`
    : ""
}`;

async function lantern(request) {
  const url = new URL(request.url);
  if (url.pathname === "/sign-in") return feedbackSignIn(request);
  if (url.pathname === "/" && request.method === "GET") {
    return new Response(homePage(), { headers: { "content-type": "text/html; charset=utf-8" } });
  }
  if (url.pathname === "/open-feedback" && request.method === "GET") {
    const user = signedInAs(request);
    if (!user) return Response.redirect(`${APP}/login?next=${encodeURIComponent(url.href)}`, 303);
    // In a real app, the server answers the app with this URL and the app opens it straight away.
    const launch = await createLaunchUrl({
      boardUrl: BOARD,
      secret: SECRET,
      user,
      path: url.searchParams.get("path") ?? "/",
    });
    return new Response(null, {
      status: 303,
      headers: { location: launch, "referrer-policy": "no-referrer", "cache-control": "no-store" },
    });
  }
  if (APP_DETAILS_DEMO && url.pathname.startsWith("/open-draft/") && request.method === "POST") {
    const user = signedInAs(request);
    const fields = DRAFTS.get(url.pathname.slice("/open-draft/".length));
    if (request.headers.get("origin") !== APP) return new Response("Forbidden", { status: 403, headers: PRIVATE });
    if (!user) return new Response("Sign in to Lantern first", { status: 401, headers: PRIVATE });
    if (!fields) return new Response("Not found", { status: 404, headers: PRIVATE });
    try {
      const location = await createFeedbackDraftLaunch({ boardUrl: BOARD, secret: SECRET, user, fields });
      return new Response(null, { status: 303, headers: { ...PRIVATE, location } });
    } catch {
      return new Response("Couldn’t open the feedback draft", { status: 503, headers: PRIVATE });
    }
  }
  if (url.pathname === "/login" && request.method === "GET") {
    const next = onLantern(url.searchParams.get("next"));
    if (!next) return new Response("next must be a Lantern URL", { status: 400 });
    return new Response(loginPage(next), { headers: { "content-type": "text/html; charset=utf-8" } });
  }
  if (url.pathname === "/login" && request.method === "POST") {
    const form = new URLSearchParams(await request.text());
    const user = USERS.find((u) => u.id === form.get("id")) ?? USERS[0];
    const next = onLantern(form.get("next"));
    if (!next) return new Response("next must be a Lantern URL", { status: 400 });
    return new Response(null, {
      status: 303,
      headers: { location: next, "set-cookie": `lantern_user=${user.id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=30` },
    });
  }
  return new Response("not found", { status: 404 });
}

// Node's request and response, as the Request and Response the handler takes and gives.
createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const request = new Request(new URL(req.url ?? "/", APP), {
    method: req.method,
    headers: Object.entries(req.headers).flatMap(([name, value]) =>
      value === undefined ? [] : [[name, Array.isArray(value) ? value.join(", ") : value]],
    ),
    ...(body ? { body } : {}),
  });
  const response = await lantern(request);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(PORT, () => console.log(`Lantern stand-in: ${APP} (board ${BOARD})`));
