// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import type { DraftRegistration } from "./app-details";

/**
 * The auth adapter: turns the host app's sign-in handoff into a verified user, and says whether a
 * user is an admin. The built-in adapter verifies a signed JWT against the host's JWKS
 * (`jwtAuth` in ./handoff.ts). The board keeps the verified user in its own session, so later
 * requests resolve to the same user through `getViewer` (./identity.ts), and `can()` asks
 * `isAdmin` for admin actions.
 */
export interface AuthAdapter {
  /**
   * Verifies a handoff credential from the host. Throws `InvalidHandoff` when it is expired,
   * forged or malformed ("please sign in again"), or `SignInUnavailable` when it can't be checked
   * right now (reading the board still works).
   */
  verifyHandoff(credential: string, now: number): Promise<Handoff>;
  /**
   * Verifies a launch credential (`createLaunchUrl` in `cherami/host`): a sign-in an app started
   * outside the board, with no tab state. Throws like `verifyHandoff`. Without it, the board
   * refuses launch links with "please sign in again".
   */
  verifyLaunch?(credential: string, now: number): Promise<Launch>;
  /** Optional, strictly time-limited registration, separate from both sign-in credentials. */
  verifyDraftRegistration?(credential: string, now: number): Promise<DraftRegistration>;
  /**
   * Verifies the host's request to erase a person (`erasePerson` in `cherami/host`): a credential of
   * its own kind, that no sign-in accepts. Throws like `verifyHandoff`. Without it, the board erases
   * nobody. Implement it only when sign-in credentials live at most two minutes: the board refuses
   * those issued before an erase for that long.
   */
  verifyErase?(credential: string, now: number): Promise<Erasure>;
  isAdmin(user: VerifiedUser): boolean;
}

/** Who the host says the user is. The board stores nothing else about them. */
export interface VerifiedUser {
  hostUserId: string;
  displayName: string;
}

export interface Handoff {
  user: VerifiedUser;
  /** Unique per credential; the board accepts each one once. */
  tokenId: string;
  /** When the credential expires (ms); its ID is remembered until then. */
  expiresAt: number;
  /** When it was issued (ms). Without it, someone just erased can't sign in again for a few minutes. */
  issuedAt?: number;
  /**
   * The sign-in request it answers: the `cherami_state` the board put in the return URL, which
   * the host must sign into the credential. The board checks it against the tab that started.
   */
  state: string;
}

/** A verified launch credential: a handoff with no tab state to match. */
export type Launch = Omit<Handoff, "state"> & {
  /** Signed draft intent with the launch expiry before any clock tolerance. */
  draftExpiresAt?: number;
};

/** A verified request from the host to erase one person. */
export interface Erasure {
  hostUserId: string;
  /** Unique per credential; the board accepts each one once. */
  tokenId: string;
  /** When the credential was issued and when it expires (ms). */
  issuedAt: number;
  expiresAt: number;
}

export class InvalidHandoff extends Error {}
export class SignInUnavailable extends Error {}
