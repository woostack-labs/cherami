// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
// In this repository only: what every example host's smoke test checks on its running board, at its
// own host and at a path of an existing site. The package's tests cover what the board does; these
// check that it does it as built and served by each platform: the page, a sign-in and its cookie, a
// post in the real database, /mcp, and the board in headless Chrome at its real https address.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { request as forward, type IncomingMessage, type ServerResponse } from "node:http";
import { createServer } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { signInHandler } from "cherami/host";

/** The two locations every smoke test runs the board at, changing only its `url` and its route. */
export const LOCATIONS = ["https://feedback.example.test", "https://example.test/feedback"] as const;

export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`smoke: ${message}`);
  console.log(`ok - ${message}`);
}

/** Runs a command to its end and returns what it printed. */
export function run(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = process.env) {
  const result = spawnSync(command, args, { cwd, env, encoding: "utf8" });
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  if (result.status !== 0) throw new Error(`smoke: ${command} ${args.join(" ")} failed`);
  return result.stdout + result.stderr;
}

const exited = (child: ChildProcess) => child.exitCode !== null || child.signalCode !== null;

/** Waits up to 60 seconds for `url` to answer at all, unless the `server` that should answer exits. */
export async function untilUp(url: string, server?: ChildProcess) {
  for (let tries = 0; tries < 300; tries++) {
    if (server && exited(server)) throw new Error("smoke: the server exited while starting; its error is above");
    if (await fetch(url).catch(() => null)) return;
    await new Promise((wait) => setTimeout(wait, 200));
  }
  throw new Error(`smoke: nothing answers at ${url}`);
}

/** Stops a server, or its process group when `pid` is negative, unless it has already exited. */
export async function stop(server: ChildProcess, pid = server.pid!) {
  if (exited(server)) return;
  process.kill(pid, "SIGTERM");
  await once(server, "exit");
}

/** The board at `boardUrl`, with automatic sign-in on, answering at its full path on `server`. */
export async function checkBoard(options: {
  server: string;
  boardUrl: string;
  /** The origin of the board's host.signInUrl, whose path is /sign-in. */
  lanternOrigin: string;
  secret: string;
  signInHandler: typeof signInHandler;
}) {
  const { server, boardUrl, lanternOrigin, secret } = options;
  const { origin, pathname } = new URL(boardUrl);
  const basePath = pathname.replace(/\/$/, "");
  const board = (path: string, init: RequestInit = {}) =>
    fetch(`${server}${basePath}${path}`, { redirect: "manual", ...init });

  if (basePath) {
    const bare = await board("?sort=new");
    check(
      bare.status === 307 && bare.headers.get("location") === `${basePath}/?sort=new`,
      `${basePath} redirects to ${basePath}/`,
    );
  }
  const page = await board("/", { headers: { accept: "text/html" } });
  const html = await page.text();
  check(
    page.status === 200 &&
      html.includes("<title>Feedback, Lantern</title>") &&
      html.includes(`<link rel="stylesheet" href="${basePath}/brand/theme.css">`),
    `serves the themed page at ${boardUrl}`,
  );

  // Maya, signed in to the stand-in Lantern, signs in to the board and posts.
  const lantern = options.signInHandler({
    boardUrl,
    secret,
    getUser: () => ({ id: "lantern-maya", name: "Maya R." }),
    signIn: () => new Response("Lantern's login", { status: 500 }),
  });
  const state = randomUUID();
  const returnTo = encodeURIComponent(`${boardUrl}/?cherami_state=${state}`);
  const back = await lantern(new Request(`${lanternOrigin}/sign-in?return_to=${returnTo}`));
  const token = new URL(back.headers.get("location")!).hash.slice("#token=".length);
  const post = (path: string, cookie: string, body: unknown) =>
    board(path, {
      method: "POST",
      headers: { origin, cookie, "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify(body),
    });
  const session = await post("/api/session", "", { token, state });
  const cookie = session.headers.get("set-cookie") ?? "";
  check(
    session.ok &&
      session.headers.get("cache-control") === "no-store" &&
      cookie.startsWith(basePath ? "__Secure-cherami_session=" : "__Host-cherami_session=") &&
      cookie.includes(`Path=${basePath}/;`),
    `Maya signs in, with a session cookie for ${basePath}/, in a response that's never stored`,
  );
  const title = `Dark mode for reports ${randomUUID().slice(0, 8)}`;
  const created = await post("/api/posts", cookie.split(";")[0]!, { title, details: "Please." });
  check(created.status === 201, "Maya posts an idea");
  const { id } = ((await created.json()) as { post: { id: number } }).post;
  const listed = await post("/mcp", "", {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "list_posts", arguments: { sort: "new" } },
  });
  const text = await listed.text();
  check(text.includes(title) && text.includes(`${boardUrl}/posts/${id}`), "/mcp lists it, with its address");

  const deepLink = `${basePath}/posts/${id}?ref=smoke`;
  const { seen, dom } = await openInChrome(server, `${origin}${deepLink}`, lanternOrigin, lantern);
  const asked = seen.filter((url) => url.origin === lanternOrigin);
  check(asked.length === 1 && asked[0]!.pathname === "/sign-in", "Chrome opens the post and asks Lantern once");
  check(
    seen.some((url) => `${url.pathname}${url.search}`.startsWith(`${deepLink}&cherami_state=`)),
    "Lantern sends her back to the same page",
  );
  check(dom.includes("Account: Maya R.") && dom.includes(title), "the post renders with Maya signed in");
  const stray = seen.filter((url) => url.origin !== lanternOrigin && !url.pathname.startsWith(`${basePath}/`));
  check(stray.length === 0, `no request left the board's path${stray.map((url) => ` ${url}`).join("")}`);
}

/**
 * Opens `url` in headless Chrome at its real https address: the board's host and Lantern's resolve to
 * a local TLS server with a throwaway certificate, which sends the board's requests to `server` and
 * Lantern's to `lantern`. Resolves to the URLs requested and the page Chrome ended on.
 */
async function openInChrome(
  server: string,
  url: string,
  lanternOrigin: string,
  lantern: (request: Request) => Promise<Response>,
): Promise<{ seen: URL[]; dom: string }> {
  const chrome = [
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].find((path) => path && existsSync(path));
  if (!chrome) throw new Error("smoke: no Chrome to load the board in; set CHROME_PATH");
  const dir = mkdtempSync(join(tmpdir(), "cherami-smoke-chrome-"));
  const [key, cert] = [join(dir, "key.pem"), join(dir, "cert.pem")];
  const subject = ["-days", "1", "-subj", "/CN=example.test", "-keyout", key, "-out", cert];
  const made = spawnSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", ...subject]);
  if (made.status !== 0) throw new Error("smoke: openssl couldn't make a certificate");

  const seen: URL[] = [];
  const tls = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => {
    const asked = new URL(req.url ?? "/", `https://${req.headers.host}`);
    // The board first asks Lantern whether it's up, with a HEAD request.
    if (req.method !== "HEAD") seen.push(asked);
    if (asked.origin !== lanternOrigin) return forwardTo(server, req, res);
    void lantern(new Request(asked)).then(async (response) => {
      res.writeHead(response.status, Object.fromEntries(response.headers)).end(await response.text());
    });
  });
  await new Promise<void>((done) => tls.listen(0, "127.0.0.1", done));
  try {
    const { port } = tls.address() as AddressInfo;
    const hosts = [new URL(url).hostname, new URL(lanternOrigin).hostname];
    const child = spawn(
      chrome,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--no-first-run",
        "--no-default-browser-check",
        "--ignore-certificate-errors",
        `--host-resolver-rules=${hosts.map((host) => `MAP ${host}:443 127.0.0.1:${port}`).join(", ")}`,
        `--user-data-dir=${join(dir, "profile")}`,
        "--virtual-time-budget=15000",
        "--dump-dom",
        url,
      ],
      { stdio: ["ignore", "pipe", "ignore"], timeout: 60_000 },
    );
    let dom = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => (dom += chunk));
    const code = await new Promise((done) => child.once("close", done));
    if (code !== 0) throw new Error(`smoke: Chrome exited with ${code}`);
    return { seen, dom };
  } finally {
    tls.close();
    tls.closeAllConnections();
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Forwards a request to `server`, keeping its path, as a reverse proxy does. */
function forwardTo(server: string, req: IncomingMessage, res: ServerResponse) {
  const { host, hostname, port } = new URL(server);
  const headers = { ...req.headers, host };
  const out = forward({ host: hostname, port, method: req.method, path: req.url, headers }, (answer) => {
    res.writeHead(answer.statusCode ?? 502, answer.headers);
    answer.pipe(res);
  });
  out.on("error", () => res.writeHead(502).end());
  req.pipe(out);
}
