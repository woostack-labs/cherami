// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CheramiConfig } from "../../src/config/types";
import {
  createFeedbackDraftLaunch,
  createLaunchUrl,
  erasePerson,
  LAUNCH_TOKEN_TYPE,
  mintHandoffToken,
} from "../../src/host";
import { ERASE_PATH, ERASE_TOKEN_TYPE } from "../../src/host/erase";
import type { BoardInputs } from "../../src/worker/board";
import type { Database } from "../../src/worker/database";
import { createHandler } from "../../src/worker/handler";
import type { PostDetail, TimelinePage } from "../../src/worker/posts";
import type { FileStorage } from "../../src/worker/storage";
import { PNG } from "../fixtures/images";

/**
 * Erasing a person through the board's own routes, with real tokens, on one database and one file
 * storage. Lantern is the host: Maya and Sam use its board, and Ada is an admin.
 */
export interface EraseSubject {
  db: Database;
  storage: FileStorage;
  /** Every row of a table. */
  rows(table: string): Promise<Record<string, unknown>[]>;
}

/** Everything that could hold something of a person's. */
export const TABLES = [
  "erased_people",
  "erased_files",
  "feedback_draft_stage",
  "post_app_details",
  "comments",
  "post_images",
  "moderation_events",
  "votes",
  "posts",
  "sessions",
  "handoff_tokens",
  "rate_limits",
  "users",
];

const BOARD = "https://lantern.example/feedback";
const SECRET = "lantern-test-secret-0123456789-abcdefghij";
const PEOPLE = {
  maya: { id: "lantern-maya", name: "Maya R." },
  sam: { id: "lantern-sam", name: "Sam O." },
  ada: { id: "lantern-ada", name: "Ada B." },
  zoe: { id: "lantern-zoe", name: "Zoe K." },
};
type Who = keyof typeof PEOPLE;
const config: CheramiConfig = {
  name: "Lantern",
  url: BOARD,
  images: true,
  comments: "signed-in",
  appDetails: true,
  host: { adminUserIds: [PEOPLE.ada.id], signInUrl: "https://lantern.example/sign-in?next={returnTo}" },
};
const assets = {
  fetch: async () => new Response("<html><head></head></html>", { headers: { "content-type": "text/html" } }),
};
const signer = { boardUrl: BOARD, secret: SECRET };

export function eraseRoutes(name: string, setup: () => Promise<EraseSubject>) {
  // Each test makes dozens of requests, which takes a slow database a while.
  describe(`erasing a person: ${name}`, { timeout: 30_000 }, () => {
    let subject: EraseSubject;
    let send: ReturnType<typeof createHandler>;
    let now: number;
    let warnings: string[];
    const cookies = {} as Record<Who, string>;

    const handler = (more: Partial<BoardInputs> = {}) =>
      createHandler(config, { database: subject.db, storage: subject.storage, assets, secret: SECRET, ...more });

    beforeEach(async () => {
      subject = await setup();
      warnings = [];
      vi.spyOn(console, "warn").mockImplementation((...args: unknown[]) => void warnings.push(args.join(" ")));
      now = Date.now();
      vi.spyOn(Date, "now").mockImplementation(() => now);
      send = handler();
    });
    afterEach(() => vi.restoreAllMocks());

    const call = (method: string, path: string, options: { as?: Who; body?: unknown; raw?: BodyInit } = {}) =>
      send(
        new Request(`${BOARD}${path}`, {
          method,
          headers: {
            origin: new URL(BOARD).origin,
            ...(options.as ? { cookie: cookies[options.as] } : {}),
            ...(options.raw ? {} : { "content-type": "application/json" }),
          },
          ...(options.raw ? { body: options.raw } : {}),
          ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
          // Node needs this to send a stream.
          ...({ duplex: "half" } as object),
        }),
      );
    const ok = async <T>(answer: Promise<Response>, status = 200) => {
      const response = await answer;
      expect(response.status).toBe(status);
      return (await response.json()) as T;
    };
    const launchToken = async (who: Who) =>
      new URL(await createLaunchUrl({ ...signer, user: PEOPLE[who] })).hash.slice("#launch=".length);
    const launch = (token: string) => call("POST", "/api/session/launch", { body: { token } });
    async function signIn(who: Who) {
      const response = await launch(await launchToken(who));
      expect(response.status).toBe(200);
      cookies[who] = response.headers.get("set-cookie")!.split(";")[0]!;
      return response;
    }
    const upload = async (who: Who) =>
      (await ok<{ image: { id: string } }>(call("POST", "/api/images", { as: who, raw: PNG as BodyInit }), 201)).image
        .id;
    const post = async (who: Who, title: string, images: string[] = []) =>
      (await ok<{ post: PostDetail }>(call("POST", "/api/posts", { as: who, body: { title, images } }), 201)).post;
    const vote = (who: Who, id: number) => ok(call("PUT", `/api/posts/${id}/vote`, { as: who }));
    const comment = async (who: Who, id: number, body: string) =>
      (
        await ok<{ comment: { id: number } }>(
          call("POST", `/api/posts/${id}/comments`, { as: who, body: { body } }),
          201,
        )
      ).comment.id;
    const moderate = (path: string, body: unknown) => ok(call("PATCH", path, { as: "ada", body }));
    const erase = (who: Who) => erasePerson({ ...signer, userId: PEOPLE[who].id, send });
    const eraseWith = (token: unknown) => call("POST", ERASE_PATH, { body: { token } });
    const stored = async (id: string) => {
      const file = await subject.storage.get(id);
      await file?.body.cancel();
      return file !== null;
    };
    const everything = async () => {
      const tables: Record<string, Record<string, unknown>[]> = {};
      for (const table of TABLES) tables[table] = await subject.rows(table);
      return tables;
    };
    /** Nothing left of a person: not their ID, name or words, nor a row under their user's id. */
    async function expectGone(who: Who, userId: unknown) {
      const tables = await everything();
      expect(JSON.stringify(tables)).not.toMatch(new RegExp(`${PEOPLE[who].id}|${PEOPLE[who].name}|${who}'s`));
      const columns = ["author_id", "user_id", "uploader_id", "actor_id", "hidden_by", "removed_by"];
      const named = Object.values(tables)
        .flat()
        .flatMap((row) => columns.map((column) => Number(row[column])));
      expect(named).not.toContain(Number(userId));
      expect(tables.erased_files).toEqual([]);
    }
    const userId = async (who: Who) =>
      (await subject.rows("users")).find((row) => row.host_user_id === PEOPLE[who].id)?.id;
    /** An erase token, or another kind, signed by hand. */
    const token = (options: { typ?: string; age?: number; lifetime?: number; secret?: string } = {}) => {
      const iat = Math.floor(now / 1000) - (options.age ?? 0);
      return new SignJWT({ name: PEOPLE.maya.name })
        .setProtectedHeader({ alg: "HS256", typ: options.typ ?? ERASE_TOKEN_TYPE })
        .setSubject(PEOPLE.maya.id)
        .setAudience(BOARD)
        .setIssuedAt(iat)
        .setExpirationTime(iat + (options.lifetime ?? 60))
        .setJti(crypto.randomUUID())
        .sign(new TextEncoder().encode(options.secret ?? SECRET));
    };

    /** Maya and Sam each with a post with an image; Maya all over Sam's, and Ada having moderated both. */
    async function populate() {
      const drafted = await launch(
        new URLSearchParams(
          new URL(
            await createFeedbackDraftLaunch({
              ...signer,
              user: PEOPLE.maya,
              fields: [{ label: "Build", value: "maya's build" }],
              register: send,
            }),
          ).hash.slice(1),
        ).get("launch")!,
      );
      cookies.maya = drafted.headers.get("set-cookie")!.split(";")[0]!;
      const { draft } = (await drafted.json()) as { draft: { binding: string; fields: unknown } };
      await signIn("sam");
      await signIn("ada");
      const files = { maya: await upload("maya"), waiting: await upload("maya"), sam: await upload("sam") };
      const samRemoved = await upload("sam");
      const mayas = (
        await ok<{ post: PostDetail }>(
          call("POST", "/api/feedback-drafts/post", {
            as: "maya",
            body: {
              binding: draft.binding,
              includeAppDetails: true,
              fields: draft.fields,
              post: { title: "maya's idea", details: "", images: [files.maya] },
            },
          }),
          201,
        )
      ).post;
      const sams = await post("sam", "Bigger map", [files.sam, samRemoved]);
      await vote("maya", sams.id);
      await vote("ada", sams.id);
      await vote("sam", mayas.id);
      await comment("sam", mayas.id, "On a post that goes");
      await comment("sam", sams.id, "Stays");
      const hidden = await comment("sam", sams.id, "Stays hidden");
      const mayasComment = await comment("maya", sams.id, "maya's comment");
      await moderate(`/api/comments/${hidden}`, { hidden: true });
      await moderate(`/api/comments/${mayasComment}`, { hidden: true });
      await moderate(`/api/posts/${sams.id}`, { status: "planned" });
      await moderate(`/api/posts/${mayas.id}`, { status: "planned" });
      await ok(call("DELETE", `/api/posts/${sams.id}/images/${samRemoved}`, { as: "ada" }));
      // A draft of Maya's nobody opened.
      await createFeedbackDraftLaunch({ ...signer, user: PEOPLE.maya, register: send });
      return { mayas, sams, files, samRemoved };
    }

    it("deletes everything of theirs, and changes nothing of anyone else's", async () => {
      const { mayas, sams, files } = await populate();
      const id = await userId("maya");
      const old = await everything();
      await erase("maya");
      await expectGone("maya", id);
      expect((await call("GET", `/api/posts/${mayas.id}`)).status).toBe(404);
      expect([await stored(files.maya), await stored(files.waiting), await stored(files.sam)]).toEqual([
        false,
        false,
        true,
      ]);
      // Her open session is signed out.
      expect(await ok(call("GET", "/api/session", { as: "maya" }))).toEqual({ viewer: null });
      expect((await call("POST", "/api/posts", { as: "maya", body: { title: "Again" } })).status).toBe(401);

      // Every other row is exactly as it was, apart from Sam's post having a vote less.
      const left = await everything();
      const others = (table: string, theirs: (row: Record<string, unknown>) => boolean) =>
        old[table]!.filter((row) => !theirs(row));
      const onMayas = (row: Record<string, unknown>) => Number(row.post_id) === mayas.id;
      const goneComments = old.comments!.filter((row) => Number(row.author_id) === Number(id)).map((row) => row.id);
      expect(left.posts).toEqual(
        others("posts", (row) => Number(row.id) === mayas.id).map((row) => ({ ...row, vote_count: 2 })),
      );
      expect(left.votes).toEqual(others("votes", (row) => onMayas(row) || Number(row.user_id) === Number(id)));
      expect(left.comments).toEqual(others("comments", (row) => onMayas(row) || goneComments.includes(row.id)));
      expect(left.moderation_events).toEqual(
        others("moderation_events", (row) => onMayas(row) || goneComments.includes(row.comment_id)),
      );
      expect(left.post_images).toEqual(others("post_images", (row) => Number(row.uploader_id) === Number(id)));
      expect(left.sessions).toEqual(others("sessions", (row) => Number(row.user_id) === Number(id)));
      expect(left.users!.filter((row) => row.host_user_id !== "")).toEqual(
        others("users", (row) => Number(row.id) === Number(id)),
      );
      expect(sams.id).not.toBe(mayas.id);

      // Again, for someone no longer there: the same answer, and nothing moves.
      await erase("maya");
      const again = await everything();
      for (const table of ["posts", "votes", "comments", "moderation_events", "post_images", "sessions", "users"]) {
        expect(again[table]).toEqual(left[table]);
      }
    });

    it("erases an admin and keeps their moderation of other people's posts, with no name to it", async () => {
      const { mayas, sams } = await populate();
      const id = await userId("ada");
      const own = await post("ada", "ada's own idea");
      await erase("ada");
      await expectGone("ada", id);
      expect((await call("GET", `/api/posts/${own.id}`)).status).toBe(404);
      const { post: kept } = await ok<{ post: PostDetail }>(call("GET", `/api/posts/${sams.id}`));
      expect(kept).toMatchObject({ title: "Bigger map", status: "planned", imageCount: 1, commentCount: 1 });
      expect((await call("GET", `/api/posts/${mayas.id}`)).status).toBe(200);
      const { entries } = await ok<TimelinePage>(call("GET", `/api/posts/${sams.id}/timeline`));
      const planned = entries.find((entry) => entry.type === "event");
      expect(planned).toMatchObject({ event: { kind: "status", status: "planned", by: { displayName: "Admin" } } });
      expect((await subject.rows("moderation_events")).length).toBe(4);
      expect((await subject.rows("comments")).filter((row) => row.hidden_at !== null)).toHaveLength(2);
      // Back as a new admin and erased again: still one nameless user, and the board goes on taking posts.
      now += 2000;
      await signIn("ada");
      await moderate(`/api/posts/${sams.id}`, { status: "done" });
      now += 2000;
      await erase("ada");
      expect((await subject.rows("users")).filter((row) => row.host_user_id === "")).toHaveLength(1);
      await post("sam", "Next idea");
    });

    it("says it failed until the last file is deleted, and finishes when called again", async () => {
      const { files } = await populate();
      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      const { storage } = subject;
      let failing = true;
      send = handler({
        storage: {
          put: (...args) => storage.put(...args),
          get: (key) => storage.get(key),
          delete: async (keys) => {
            if (!failing) return storage.delete(keys);
            // One file goes, then the storage stops answering.
            await storage.delete(keys.slice(0, 1));
            throw new Error("storage went away");
          },
        },
      });
      await expect(erase("maya")).rejects.toThrow("503 erase_incomplete");
      await expect(erase("maya")).rejects.toThrow("503 erase_incomplete");
      expect(JSON.stringify(errors.mock.calls)).not.toMatch(/maya/i);
      const left = async () => (await Promise.all([files.maya, files.waiting].map(stored))).filter(Boolean).length;
      expect(await left()).toBe(1);
      failing = false;
      await erase("maya");
      expect(await left()).toBe(0);
      expect(await stored(files.sam)).toBe(true);
      expect(await subject.rows("erased_files")).toEqual([]);
    });

    it("says it failed when the database fails, and finishes when called again", async () => {
      const { mayas } = await populate();
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { erase: real, ...erasure } = subject.db.erasure!;
      const failOnce = vi.fn<typeof real>(real).mockRejectedValueOnce(new Error("database went away"));
      send = handler({ database: { ...subject.db, erasure: { ...erasure, erase: failOnce } } });
      await expect(erase("maya")).rejects.toThrow("503 erase_incomplete");
      expect((await call("GET", `/api/posts/${mayas.id}`)).status).toBe(200);
      await erase("maya");
      expect((await call("GET", `/api/posts/${mayas.id}`)).status).toBe(404);
    });

    it("takes only an unused, unexpired erase token of the host's", async () => {
      await signIn("maya");
      await signIn("ada");
      const handoff = await mintHandoffToken({ ...signer, user: PEOPLE.maya, state: "tab" });
      const refused: [unknown, string][] = [
        [handoff, "it isn't an erase token (typ)"],
        [await launchToken("maya"), "it isn't an erase token (typ)"],
        [await token({ typ: LAUNCH_TOKEN_TYPE }), "it isn't an erase token (typ)"],
        [await token({ age: 95 }), `"exp" claim timestamp check failed`],
        [await token({ lifetime: 120 }), "erase tokens may live at most 60 seconds"],
        [await token({ secret: "someone-elses-secret-0123456789-abcdefgh" }), "signature verification failed"],
        [undefined, "missing"],
      ];
      for (const [bad, why] of refused) {
        warnings = [];
        const response = await eraseWith(bad);
        expect(response.status).toBe(401);
        expect(await response.json()).toEqual({ error: "invalid_erase_token" });
        expect(warnings.join()).toContain(why);
      }
      // A session is no use here, an admin's included.
      expect((await call("POST", ERASE_PATH, { as: "ada", body: {} })).status).toBe(401);
      expect((await call("GET", ERASE_PATH, { as: "ada" })).status).toBe(404);
      expect(await userId("maya")).toBeDefined();

      // An erase token signs nobody in.
      const good = await token();
      expect((await launch(good)).status).toBe(401);
      expect((await call("POST", "/api/session", { body: { token: good, state: "tab" } })).status).toBe(401);
      expect(await (await eraseWith(good)).json()).toEqual({ erased: true });
      now += 2000;
      await signIn("maya");
      expect((await eraseWith(good)).status).toBe(401);
      expect(await userId("maya")).toBeDefined();
    });

    it("lets no older token bring them back, and a newer one sign them in as somebody new", async () => {
      await signIn("maya");
      const id = await userId("maya");
      const older = await launchToken("maya");
      const handoff = await mintHandoffToken({ ...signer, user: PEOPLE.maya, state: "tab" });
      let registration: Request | undefined;
      await createFeedbackDraftLaunch({
        ...signer,
        user: PEOPLE.maya,
        register: async (request) => {
          registration = request;
          return new Response(null, { status: 201 });
        },
      });
      await erase("maya");
      expect((await launch(older)).status).toBe(401);
      expect((await call("POST", "/api/session", { body: { token: handoff, state: "tab" } })).status).toBe(401);
      expect(warnings.join()).toContain("it was issued before the person was erased");
      expect((await send(registration!)).status).toBe(409);
      await expectGone("maya", id);
      now += 2000;
      expect(await (await signIn("maya")).json()).toMatchObject({ viewer: { displayName: "Maya R." } });
      expect(await userId("maya")).not.toBe(id);
    });

    it("stops a request already under way, even when someone new signs in meanwhile", async () => {
      await signIn("sam");
      await signIn("maya");
      const id = await userId("maya");
      vi.spyOn(console, "error").mockImplementation(() => {});
      const put = vi.spyOn(subject.storage, "put");
      // The board has read her session by the time it reads the picture.
      const slow = new ReadableStream<Uint8Array>(
        {
          async pull(controller) {
            await erase("maya");
            await signIn("zoe");
            controller.enqueue(PNG);
            controller.close();
          },
        },
        { highWaterMark: 0 },
      );
      expect((await call("POST", "/api/images", { as: "maya", raw: slow })).status).toBe(500);
      await expectGone("maya", id);
      expect(await subject.rows("post_images")).toEqual([]);
      expect(put).not.toHaveBeenCalled();
    });

    it("deletes the file of an upload cut off just after it was stored", async () => {
      await signIn("maya");
      const { storage } = subject;
      // The file is stored, and then nothing of the request runs any more.
      const key = await new Promise<string>((done) => {
        const put: FileStorage["put"] = async (id, ...rest) => {
          await storage.put(id, ...rest);
          done(id);
          return new Promise(() => {});
        };
        send = handler({ storage: { put, get: (id) => storage.get(id), delete: (ids) => storage.delete(ids) } });
        void call("POST", "/api/images", { as: "maya", raw: PNG as BodyInit });
      });
      expect(await stored(key)).toBe(true);
      send = handler();
      await erase("maya");
      expect(await stored(key)).toBe(false);
      expect(await subject.rows("post_images")).toEqual([]);
    });

    it("keeps no file of an upload whose person is erased while it's being stored", async () => {
      await signIn("maya");
      const { storage } = subject;
      const real = storage.put.bind(storage);
      const put = vi.spyOn(storage, "put").mockImplementation(async (...args) => {
        await erase("maya");
        await real(...args);
      });
      expect((await call("POST", "/api/images", { as: "maya", raw: PNG as BodyInit })).status).toBe(401);
      expect(put).toHaveBeenCalledOnce();
      expect(await stored(put.mock.calls[0]![0])).toBe(false);
    });

    it("says when the board can't erase, and leaves such a board working", async () => {
      const { erasure: _none, ...custom } = subject.db;
      send = handler({ database: custom });
      await signIn("maya");
      await expect(erase("maya")).rejects.toThrow("501 erase_not_supported_by_database");
      const { appDetails: _off, ...readOnly } = config;
      send = createHandler(readOnly, { database: subject.db, storage: subject.storage, assets, auth: null });
      await expect(erase("maya")).rejects.toThrow("501 erase_needs_signed_handoff");
      expect(await userId("maya")).toBeDefined();
    });
  });
}
