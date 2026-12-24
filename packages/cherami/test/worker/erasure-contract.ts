// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/worker/database";
import type { ErasureRecords } from "../../src/worker/erasure";

const T0 = Date.UTC(2026, 10, 1);
const KEPT = 150_000;
const maya = { hostUserId: "lantern-maya", displayName: "Maya R." };
const person = {
  hostUserId: maya.hostUserId,
  personHash: "hash-of-maya",
  erasedAt: T0,
  expiresAt: T0 + KEPT,
  actorName: "Admin",
};
const before = { personHash: person.personHash, issuedAt: T0 };
const after = { personHash: person.personHash, issuedAt: T0 + 1000 };

/** The part of `databaseContract` for an adapter with `erasure`; one without it skips these. */
export function erasureContract(setup: () => Promise<{ db: Database }>) {
  describe("erasing a person", () => {
    let db: Database;
    let erasure: ErasureRecords;
    beforeEach(async ({ skip }) => {
      ({ db } = await setup());
      if (!db.erasure) skip();
      erasure = db.erasure!;
    });
    const user = (hostUserId: string) => db.upsertUser({ hostUserId, displayName: hostUserId }, T0);

    it("deletes their posts, votes and sessions, and nobody else's", async () => {
      const [id, sam] = [await db.upsertUser(maya, T0), await user("lantern-sam")];
      const theirs = await db.createPost(id, { title: "Dark mode", details: "" }, T0);
      const kept = await db.createPost(sam, { title: "Bigger map", details: "Please." }, T0);
      await db.setVote(kept.id, id, true, T0);
      await db.setVote(theirs.id, sam, true, T0);
      await db.createSession({ idHash: "maya", userId: id, expiresAt: T0 + KEPT }, T0);
      await db.createSession({ idHash: "sam", userId: sam, expiresAt: T0 + KEPT }, T0);
      await erasure.erase(person);
      await erasure.erase(person);
      expect(await db.getPost(theirs.id, null)).toBeNull();
      expect(await db.findSession("maya", T0)).toBeNull();
      expect(await db.findSession("sam", T0)).toMatchObject({ userId: sam, displayName: "lantern-sam" });
      expect(await db.getPost(kept.id, sam)).toEqual(kept);
    });

    it("keeps an erased admin's changes to other people's posts, under the name it's given", async () => {
      const [admin, sam] = [await db.upsertUser(maya, T0), await user("lantern-sam")];
      const kept = await db.createPost(sam, { title: "Bigger map", details: "" }, T0);
      await db.moderatePost(kept.id, admin, { status: "planned", hidden: true }, T0 + 1);
      await erasure.erase(person);
      const post = await db.getPost(kept.id, null, { includeHidden: true });
      expect(post).toMatchObject({ status: "planned", hidden: true, author: { displayName: "lantern-sam" } });
      expect(post?.history?.map((event) => [event.kind, event.by.displayName])).toEqual([
        ["hidden", "Admin"],
        ["status", "Admin"],
      ]);
    });

    it("refuses a sign-in issued up to the erase, and takes a newer one as a new person", async () => {
      const id = await db.upsertUser(maya, T0);
      const post = await db.createPost(id, { title: "Dark mode", details: "" }, T0);
      await erasure.erase(person);
      expect(await erasure.signIn(maya, before, T0)).toBeNull();
      const again = await erasure.signIn(maya, after, T0 + 1000);
      expect(again).not.toBeNull();
      // Neither id comes back, so nothing still naming the old ones reaches the new ones.
      expect(again).not.toBe(id);
      expect((await db.createPost(again!, { title: "Back", details: "" }, T0 + 1000)).id).not.toBe(post.id);
      // Kept until those credentials have all expired, then forgotten.
      await db.pruneExpired(person.expiresAt);
      expect(await erasure.signIn(maya, before, T0)).toBeNull();
      await db.pruneExpired(person.expiresAt + 1);
      expect(await erasure.signIn(maya, before, T0)).toBe(again);
    });

    it("never gives a deleted comment's id to a new one", async ({ skip }) => {
      if (!db.comments) skip();
      const [id, sam] = [await db.upsertUser(maya, T0), await user("lantern-sam")];
      const kept = await db.createPost(sam, { title: "Bigger map", details: "" }, T0);
      const comment = (author: number) => db.comments!.add(kept.id, author, "A comment", T0);
      const theirs = (await comment(id))!;
      await erasure.erase(person);
      const next = (await comment(sam))!;
      expect(next.id).toBeGreaterThan(theirs.id);
      expect(await db.comments!.delete(next.id, sam)).toBe(true);
      expect((await comment(sam))!.id).toBeGreaterThan(next.id);
    });

    it("lets no older sign-in through while the erase runs", async () => {
      for (let i = 0; i < 5; i++) {
        const one = { ...maya, hostUserId: `lantern-${i}` };
        const hash = `hash-${i}`;
        await db.upsertUser(one, T0);
        const [id] = await Promise.all([
          erasure.signIn(one, { personHash: hash, issuedAt: T0 }, T0),
          erasure.erase({ ...person, hostUserId: one.hostUserId, personHash: hash }),
        ]);
        if (id === null) continue;
        // It came first, so the erase took its user too.
        await expect(db.createSession({ idHash: hash, userId: id, expiresAt: T0 + KEPT }, T0)).rejects.toThrow(
          /foreign key/i,
        );
      }
    });

    it("lists the files of deleted images until they're forgotten", async ({ skip }) => {
      if (!db.images) skip();
      const [id, sam] = [await db.upsertUser(maya, T0), await user("lantern-sam")];
      const image = { type: "image/png", size: 10, width: 1, height: 1 } as const;
      const [posted, waiting, other] = ["posted000000000000000a", "waiting00000000000000a", "other0000000000000000a"];
      await db.images!.add({ ...image, id: posted, uploaderId: id }, T0);
      await db.images!.add({ ...image, id: waiting, uploaderId: id }, T0);
      await db.images!.add({ ...image, id: other, uploaderId: sam }, T0);
      await db.createPost(id, { title: "Dark mode", details: "", images: [posted] }, T0);
      await erasure.erase(person);
      expect(await db.images!.find(posted)).toBeNull();
      expect(await db.images!.find(other)).not.toBeNull();
      expect((await erasure.files()).sort()).toEqual([posted, waiting]);
      await erasure.forgetFiles([posted]);
      await erasure.erase(person);
      expect(await erasure.files()).toEqual([waiting]);
      await erasure.forgetFiles([waiting]);
      expect(await erasure.files()).toEqual([]);
    });
  });
}
