// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { parseAppDetails, type AppDetail } from "../host/app-details";
import type { IssuedCredential } from "./erasure";
import type { PostDetail, PostInput } from "./posts";

export const APP_DETAILS_TTL = 90 * 86_400_000;
export const APP_DETAILS_PRUNE_LIMIT = 100;

export interface DraftKey {
  boardUrl: string;
  launchId: string;
  subject: string;
}

export interface DraftRegistration extends DraftKey {
  expiresAt: number;
  /** When the credential was issued (ms). */
  issuedAt?: number;
  fields: AppDetail[];
}

/** Optional adapter contract; nothing in a normal post projection may describe these records. */
export interface AppDetailsRecords {
  /**
   * Insert an unexpired handoff without replacing a previous registration or claim. An adapter with
   * `erasure` also refuses one whose person was erased at or after `credential.issuedAt`.
   */
  stage(draft: DraftRegistration, credential?: IssuedCredential): Promise<boolean>;
  /** Atomically clear and return a matching unexpired payload, once. Null is unavailable; [] is intentional. */
  claim(draft: DraftKey, now: number): Promise<AppDetail[] | null>;
  /** Like createPost, with a nonempty sidecar committed with the post, vote and image attachments. */
  createPost(authorId: number, input: PostInput, now: number, fields: AppDetail[]): Promise<PostDetail>;
  /** Fresh read: also require the same live session and an existing post, including hidden posts. */
  read(postId: number, sessionHash: string, now: number): Promise<AppDetail[] | null>;
  /** Check just the feature schema, without reading anyone's data. */
  check(): Promise<void>;
  /** Bounded physical cleanup for both lifetimes. Actual post deletion must also cascade. */
  prune(now: number): Promise<void>;
}

export const APP_DETAILS_METHODS = ["stage", "claim", "createPost", "read", "check", "prune"] as const;

export function decodeAppDetails(json: string) {
  const fields = parseAppDetails(JSON.parse(json));
  if (!fields) throw new Error("invalid stored app details");
  return fields;
}
