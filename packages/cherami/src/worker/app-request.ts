// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Board, InputsFor } from "./board";
import { can, type Action, type Viewer } from "./identity";
import { consume, type LimitName } from "./rate-limit";

/** What a platform entry passes with each request. */
export interface Platform {
  /** The board's database, sign-in and static files, for its config (see `loadBoard`). */
  inputs: InputsFor;
  /** Keeps background work (pruning, webhooks) going after the response, where the platform has it. */
  waitUntil?: ((promise: Promise<unknown>) => void) | undefined;
  /** The client's IP address, for the per-address rate limits. */
  clientIp?: string | null | undefined;
  /** How this platform gets file storage, for the error when `images` is on without it (`STORAGE_FIX`). */
  storageFix?: string | undefined;
}

export type AppEnv = { Bindings: Platform & { board: Board }; Variables: { board: Board; viewer: Viewer } };

export const noStore = { "cache-control": "no-store" };

/** Answers 401 or 403 when the viewer may not, or null when they may. */
export function denied(c: Context<AppEnv>, action: Action) {
  const viewer = c.get("viewer");
  if (can(viewer, action)) return null;
  return viewer.kind === "user"
    ? c.json({ error: "forbidden" }, 403, noStore)
    : c.json({ error: "sign_in_required" }, 401, noStore);
}

export async function limited(c: Context<AppEnv>, name: LimitName, subject: string) {
  const retryAfter = await consume(c.get("board").db, name, subject);
  if (retryAfter === null) return null;
  return c.json({ error: "rate_limited", retryAfter }, 429, { ...noStore, "retry-after": String(retryAfter) });
}

/** The most bytes `readJson` reads: room for the longest post, with every character escaped. */
const JSON_MAX_BYTES = 64 * 1024;

/** The request's JSON body, or undefined when it isn't JSON. Answers 413 when it's over 64 KB. */
export async function readJson(c: Context<AppEnv>): Promise<unknown> {
  try {
    const bytes = await readAtMost(c.req.raw, JSON_MAX_BYTES);
    if (bytes) return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
  throw new HTTPException(413, { res: c.json({ error: "too_large", max: JSON_MAX_BYTES }, 413, noStore) });
}

/** The request's body, or null when it's longer than `max` bytes. */
export async function readAtMost(request: Request, max: number): Promise<Uint8Array | null> {
  if (!request.body) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return bytes;
}
