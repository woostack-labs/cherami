// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { beforeEach, describe, expect, it } from "vitest";
import { APP_DETAILS_PRUNE_LIMIT, APP_DETAILS_TTL, type AppDetailsRecords } from "../../src/worker/app-details";
import type { Database } from "../../src/worker/database";
import type { ContractSubject } from "./database-contract";

export interface AppDetailsSubject extends ContractSubject {
  refuseAttachment(): Promise<void>;
  count(table: "feedback_draft_stage" | "post_app_details" | "posts" | "votes"): Promise<number>;
}

const fields = [{ label: "App build", value: "demo-42" }];
const image = "image00000000000000001";
const host = "https://board.example.test/feedback";
const marker = "adapter-contract-session";

export function appDetailsContract(name: string, setup: () => Promise<AppDetailsSubject>) {
  describe(`private app details adapter contract: ${name}`, () => {
    let subject: AppDetailsSubject;
    let db: Database;
    let details: AppDetailsRecords;
    let now: number;
    beforeEach(async () => {
      subject = await setup();
      db = subject.db;
      details = db.appDetails!;
      now = Date.now();
    });

    const loadPoster = async () => {
      const author = await db.upsertUser({ hostUserId: "author", displayName: "Author" }, now);
      await db.images!.add({ id: image, uploaderId: author, type: "image/png", size: 2, width: 1, height: 1 }, now);
      return author;
    };

    it("picks up one live matching stage, leaves only a marker, and prunes in bounded batches", async () => {
      await details.check();
      const key = { boardUrl: host, launchId: "draft", subject: "author" };
      const draft = { ...key, expiresAt: now + 50_000, fields };
      expect(await details.stage(draft)).toBe(true);
      expect(await details.stage(draft)).toBe(false);
      expect(await details.claim({ ...key, boardUrl: `${host}/other` }, now)).toBeNull();
      expect(await details.claim({ ...key, subject: "other" }, now)).toBeNull();
      expect(await details.claim(key, draft.expiresAt)).toBeNull();
      expect(await details.claim(key, draft.expiresAt - 1)).toEqual(fields);
      expect(await details.claim(key, now)).toBeNull();
      expect(await details.stage(draft)).toBe(false);
      const concurrently = { ...draft, launchId: "concurrent" };
      await details.stage(concurrently);
      expect(await Promise.all([details.claim(concurrently, now), details.claim(concurrently, now)])).toEqual(
        expect.arrayContaining([fields, null]),
      );
      for (let i = 0; i < APP_DETAILS_PRUNE_LIMIT; i++) {
        expect(await details.stage({ ...draft, launchId: `next-${i}`, fields: [] })).toBe(true);
      }
      expect(await subject.count("feedback_draft_stage")).toBe(APP_DETAILS_PRUNE_LIMIT + 2);
      await details.prune(draft.expiresAt);
      expect(await subject.count("feedback_draft_stage")).toBe(2);
      await details.prune(draft.expiresAt);
      expect(await subject.count("feedback_draft_stage")).toBe(0);
      expect(await details.stage({ ...draft, expiresAt: now - 1 })).toBe(false);
    });

    it("commits details, image links and vote together; hides without deletion; cuts off at 90 days", async () => {
      const author = await loadPoster();
      const expiresAt = now + APP_DETAILS_TTL;
      await db.createSession({ idHash: marker, userId: author, expiresAt: expiresAt + 60_000 }, now);
      const [post, other] = await Promise.all([
        details.createPost(author, { title: "Idea", details: "Post text", images: [image] }, now, fields),
        details.createPost(author, { title: "Second", details: "" }, now, [{ label: "Build", value: "demo-43" }]),
      ]);
      expect(post).toMatchObject({ voteCount: 1, voted: true, images: [{ id: image }] });
      expect(other).toMatchObject({ voteCount: 1, voted: true });
      expect(post).not.toHaveProperty("appDetails");
      expect(await details.read(post.id, "missing session", now)).toBeNull();
      expect(await details.read(other.id, marker, now)).toEqual([{ label: "Build", value: "demo-43" }]);
      await db.moderatePost(post.id, author, { hidden: true }, now);
      expect(await details.read(post.id, marker, expiresAt - 1)).toEqual(fields);
      expect(await details.read(post.id, marker, expiresAt)).toBeNull();
      expect(await subject.count("post_app_details")).toBe(2);
      await subject.deletePost(other.id);
      expect(await details.read(other.id, marker, now)).toBeNull();
      expect(await subject.count("post_app_details")).toBe(1);
      await db.deleteSession(marker);
      expect(await details.read(post.id, marker, now)).toBeNull();
      await details.prune(expiresAt);
      expect(await subject.count("post_app_details")).toBe(0);
      expect(await subject.count("posts")).toBe(1);
    });

    it("rolls back the post, author's vote and image association when the sidecar insert fails", async () => {
      const author = await loadPoster();
      await subject.refuseAttachment();
      const input = { title: "Do not publish", details: "", images: [image] };
      await expect(details.createPost(author, input, now, fields)).rejects.toThrow(/test refusal|refuse_app_details/);
      expect(await subject.count("posts")).toBe(0);
      expect(await subject.count("votes")).toBe(0);
      expect(await subject.count("post_app_details")).toBe(0);
      expect(await db.images!.find(image)).toMatchObject({ postId: null });
      const plain = await db.createPost(author, input, now);
      expect(plain).toMatchObject({ voteCount: 1, images: [{ id: image }] });
      expect(await subject.count("post_app_details")).toBe(0);
    });
  });
}
