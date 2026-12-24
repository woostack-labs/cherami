// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { createClient, type Client } from "@libsql/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { libsqlTarget, migrate } from "../../src/cli/migrate";
import { createHandler, type BoardHandler } from "../../src/worker/handler";
import { libsqlDatabase } from "../../src/worker/libsql";

const BOARD = "https://feedback.example.com";
const CHUNK = 16 * 1024;
let client: Client;
let handler: BoardHandler;
let cookie = "";

const send = (method: string, path: string, body: BodyInit) =>
  handler(
    new Request(`${BOARD}${path}`, {
      method,
      headers: { origin: BOARD, cookie, "content-type": "application/json" },
      body,
      duplex: "half",
    } as RequestInit),
  );

beforeAll(async () => {
  client = createClient({ url: ":memory:" });
  await migrate(libsqlTarget(client), "src/worker/d1/migrations");
  handler = createHandler(
    { url: BOARD, name: "Example", comments: "signed-in" },
    {
      database: libsqlDatabase(client),
      auth: {
        verifyHandoff: async (credential, now) => ({
          user: { hostUserId: credential, displayName: credential },
          tokenId: crypto.randomUUID(),
          expiresAt: now + 60_000,
          state: "s",
        }),
        verifyErase: () => Promise.reject(new Error("the body should have been refused")),
        isAdmin: () => true,
      },
      assets: { fetch: async () => new Response("not found", { status: 404 }) },
    },
  );
  const signedIn = await send("POST", "/api/session", JSON.stringify({ token: "admin", state: "s" }));
  cookie = signedIn.headers.get("set-cookie")!.split(";")[0]!;
  await send("POST", "/api/posts", JSON.stringify({ title: "First" }));
  await send("POST", "/api/posts/1/comments", JSON.stringify({ body: "First" }));
});
afterAll(() => client.close());

/** A body of 1 MB in chunks, so with no Content-Length, and how much of it was read. */
function streamed() {
  const read = { sent: 0, canceled: false };
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      read.sent += CHUNK;
      controller.enqueue(new Uint8Array(CHUNK).fill(0x20));
      if (read.sent >= 64 * CHUNK) controller.close();
    },
    cancel() {
      read.canceled = true;
    },
  });
  return { body, read };
}

/** It stops at the chunk that passes the limit; the stream may have one more ready. */
function expectStopped(read: { sent: number; canceled: boolean }) {
  expect(read.sent).toBeLessThanOrEqual(6 * CHUNK);
  expect(read.canceled).toBe(true);
}

describe("JSON request bodies", () => {
  it.each([
    ["POST", "/api/session"],
    ["POST", "/api/session/launch"],
    ["POST", "/api/posts"],
    ["PATCH", "/api/posts/1"],
    ["POST", "/api/posts/1/comments"],
    ["PATCH", "/api/comments/1"],
    ["POST", "/erase-person"],
  ])("are limited to 64 KB, with no Content-Length: %s %s", async (method, path) => {
    const { body, read } = streamed();
    const response = await send(method, path, body);
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: "too_large", max: 65_536 });
    expectStopped(read);
  });

  it("are limited to 64 KB on /mcp, with no Content-Length", async () => {
    const { body, read } = streamed();
    const response = await send("POST", "/mcp", body);
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ error: { message: "Request too large." } });
    expectStopped(read);
  });

  it("have room for the longest post with every character escaped", async () => {
    const escaped = (count: number) => "\\ud83d\\ude00".repeat(count);
    const body = `{"title":"${escaped(120)}","details":"${escaped(5000)}"}`;
    expect((await send("POST", "/api/posts", body)).status).toBe(201);
  });
});
