// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).

export const LEGACY_STORE = "legacy";

export interface OidcTransaction {
  state: string;
  nonce: string;
  verifier: string;
  returnTo: string;
}

export interface OidcStorage {
  /** undefined means the additive migration hasn't been applied; null means unclaimed. */
  binding(): Promise<string | null | undefined>;
  /** Serialized with legacy's first identity write. Refuse without writing if not fresh. */
  bindFresh(binding: string): Promise<boolean>;
  /** Permanently exclude OIDC before a legacy identity/draft write. Works before migration too. */
  claimLegacy(): Promise<boolean>;
  begin(browserHash: string, transaction: OidcTransaction, now: number, expiresAt: number): Promise<void>;
  /** Check state and expiry and consume the matched record as one indivisible operation. */
  claim(browserHash: string, state: string, now: number): Promise<OidcTransaction | null>;
}

// The pre-existing dialect adapters use positional parameters; pass a small SQL executor so the
// same fence and atomic claims apply in D1, libSQL and Postgres.
export function oidcStorage(
  first: <T>(sql: string, args?: unknown[]) => Promise<T | null>,
  run: (sql: string, args?: unknown[]) => Promise<unknown>,
  missingTable: (error: unknown) => boolean,
): OidcStorage {
  async function binding() {
    try {
      const row = await first<{ binding: string | null }>("SELECT binding FROM cherami_auth_store WHERE id = 1");
      if (!row) throw new Error("cherami: missing board auth store record");
      return row.binding;
    } catch (error) {
      if (missingTable(error)) return undefined;
      throw error;
    }
  }
  return {
    binding,
    async bindFresh(wanted) {
      const current = await binding();
      if (current !== null) return current === wanted;
      await run(
        `UPDATE cherami_auth_store SET binding = ? WHERE id = 1 AND binding IS NULL
           AND NOT EXISTS (SELECT 1 FROM users)
           AND NOT EXISTS (SELECT 1 FROM sessions)
           AND NOT EXISTS (SELECT 1 FROM handoff_tokens)
           AND NOT EXISTS (SELECT 1 FROM feedback_draft_stage)
           AND NOT EXISTS (SELECT 1 FROM posts)`,
        [wanted],
      );
      return (await binding()) === wanted;
    },
    async claimLegacy() {
      const current = await binding();
      if (current !== null) return current === undefined || current === LEGACY_STORE;
      await run("UPDATE cherami_auth_store SET binding = ? WHERE id = 1 AND binding IS NULL", [LEGACY_STORE]);
      return (await binding()) === LEGACY_STORE;
    },
    async begin(browserHash, transaction, now, expiresAt) {
      await run(
        `DELETE FROM oidc_transactions WHERE browser_hash IN (
          SELECT browser_hash FROM oidc_transactions WHERE expires_at <= ? ORDER BY expires_at LIMIT 128
        )`,
        [now],
      );
      await run(
        `INSERT INTO oidc_transactions (browser_hash, state, nonce, pkce_verifier, return_to, expires_at)
         VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (browser_hash) DO UPDATE SET state = excluded.state,
           nonce = excluded.nonce, pkce_verifier = excluded.pkce_verifier,
           return_to = excluded.return_to, expires_at = excluded.expires_at`,
        [browserHash, transaction.state, transaction.nonce, transaction.verifier, transaction.returnTo, expiresAt],
      );
    },
    claim: (browserHash, state, now) =>
      first<OidcTransaction>(
        `DELETE FROM oidc_transactions WHERE browser_hash = ? AND state = ? AND expires_at > ?
         RETURNING state, nonce, pkce_verifier AS verifier, return_to AS "returnTo"`,
        [browserHash, state, now],
      ),
  };
}
