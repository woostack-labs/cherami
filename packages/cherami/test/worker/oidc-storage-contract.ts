// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { describe, expect, it } from "vitest";
import type { Database } from "../../src/worker/database";

export function oidcStorageContract(fresh: () => Promise<{ db: Database; count(table: string): Promise<number> }>) {
  describe("OIDC isolation and authorization transactions", () => {
    it("elects only one board binding and refuses legacy use", async () => {
      const { db } = await fresh();
      const store = db.oidc!;
      expect(await store.binding()).toBeNull();
      const contenders = ["production-board", "other-environment"];
      const results = await Promise.all(contenders.map((binding) => store.bindFresh(binding)));
      expect(results.filter(Boolean)).toHaveLength(1);
      const winner = contenders[results.indexOf(true)]!;
      expect(await store.binding()).toBe(winner);
      expect(await store.bindFresh(winner)).toBe(true);
      expect(await store.claimLegacy()).toBe(false);
    });

    it("serializes the first legacy identity write against activating OIDC", async () => {
      const { db } = await fresh();
      const store = db.oidc!;
      const [legacy, oidc] = await Promise.all([store.claimLegacy(), store.bindFresh("board")]);
      expect(legacy).not.toBe(oidc);
      expect(await store.binding()).toBe(legacy ? "legacy" : "board");
      expect(await store.claimLegacy()).toBe(legacy);
      expect(await store.bindFresh("board")).toBe(oidc);
    });

    it("leaves old identity and session rows untouched, and refuses to bind", async () => {
      const { db, count } = await fresh();
      const userId = await db.upsertUser({ hostUserId: "legacy-person", displayName: "Sample person" }, 20);
      await db.createSession({ userId, idHash: "legacy-session", expiresAt: 500 }, 20);
      expect(await db.oidc!.bindFresh("board")).toBe(false);
      expect(await db.oidc!.binding()).toBeNull();
      expect(await count("oidc_transactions")).toBe(0);
      expect(await count("users")).toBe(1);
      expect(await db.findSession("legacy-session", 400)).toMatchObject({ userId, hostUserId: "legacy-person" });
    });

    it("answers when a session was saved, which extending it doesn't move", async () => {
      const { db } = await fresh();
      const userId = await db.upsertUser({ hostUserId: "person", displayName: "Sample person" }, 20);
      await db.createSession({ userId, idHash: "session", expiresAt: 500 }, 20);
      await db.extendSession("session", 900);
      expect(await db.findSession("session", 600)).toMatchObject({ createdAt: 20, expiresAt: 900 });
    });

    it("checks state, browser, supersession and strict expiry, and atomically consumes once", async () => {
      const { db, count } = await fresh();
      const store = db.oidc!;
      const tx = { state: "state", nonce: "a nonce", verifier: "a verifier", returnTo: "/ideas/" };
      expect(await store.bindFresh("board")).toBe(true);
      await store.begin("browser", { ...tx, state: "expired" }, 1, 20);
      await store.begin("other browser", tx, 1, 20);
      await store.begin("browser", tx, 2, 30);
      expect(await store.claim("browser", "expired", 3)).toBeNull();
      expect(await store.claim("wrong browser", tx.state, 3)).toBeNull();
      expect(await store.claim("other browser", tx.state, 20)).toBeNull();
      const parallel = await Promise.all(Array.from({ length: 3 }, () => store.claim("browser", tx.state, 20)));
      expect(parallel.filter(Boolean)).toEqual([tx]);
      expect(await store.claim("browser", tx.state, 20)).toBeNull();
      await store.begin("fresh", tx, 25, 35);
      expect(await count("oidc_transactions")).toBe(1);
    });
  });
}
