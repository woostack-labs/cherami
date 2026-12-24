// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import type { Sort, Status } from "../config/types";
import { parseAppDetails, type AppDetail } from "../host/app-details";
import type { ModerationChange, PostComment, PostDetail, PostPage, TimelinePage } from "../worker/posts";
import { onBoard } from "./base";

export type {
  ModerationChange,
  ModerationEvent,
  PostComment,
  PostDetail,
  PostImage,
  PostPage,
  PostSummary,
  TimelineEntry,
  TimelineEvent,
  TimelinePage,
} from "../worker/posts";

export class NotFoundError extends Error {}

let signInRequired: (() => void) | null = null;
/** On an OpenID Connect board, what runs when a read is refused because the session ended. */
export function onSignInRequired(run: (() => void) | null) {
  signInRequired = run;
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(onBoard(url), { signal: signal ?? null, headers: { accept: "application/json" } });
  if (response.status === 404) throw new NotFoundError(url);
  if (response.status === 401 && signInRequired) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    if (body?.error === "sign_in_required" && !signal?.aborted) {
      signInRequired();
      // The sign-in page replaces whatever asked, so it gets no answer, and shows no load error.
      return new Promise(() => {});
    }
  }
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return (await response.json()) as T;
}

/** The board's list. `hidden` (admins only) lists hidden posts, the Hidden filter. `q` searches. */
export function fetchPosts(
  query: { sort: Sort; status: Status | "all" | "hidden"; q?: string; cursor?: string | null },
  signal?: AbortSignal,
) {
  const params =
    query.status === "hidden"
      ? new URLSearchParams({ sort: query.sort, hidden: "true" })
      : new URLSearchParams({ sort: query.sort, status: query.status });
  if (query.q) params.set("q", query.q);
  if (query.cursor) params.set("cursor", query.cursor);
  return getJson<PostPage>(`/api/posts?${params}`, signal);
}

export async function fetchPost(id: number, signal?: AbortSignal) {
  return (await getJson<{ post: PostDetail }>(`/api/posts/${id}`, signal)).post;
}

export interface Viewer {
  /** The board's own number for this person. Only on OpenID Connect boards. */
  id?: number;
  displayName: string;
  admin: boolean;
}

/** A refused write: `status` and the server's `error` code (and `retryAfter` for 429). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: { error?: string; retryAfter?: number; fields?: { field: string; error: string }[] },
  ) {
    super(body.error ?? `answered ${status}`);
  }
}

const confidentialRequest = { cache: "no-store", redirect: "error", referrerPolicy: "no-referrer" } as const;

async function send<T>(
  method: string,
  url: string,
  body?: unknown,
  confidential = false,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(onBoard(url), {
    method,
    credentials: "same-origin",
    ...(confidential ? confidentialRequest : {}),
    signal: signal ?? null,
    headers: { accept: "application/json", ...(body === undefined ? {} : { "content-type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const json = (await response.json().catch(() => ({}))) as T & ApiError["body"];
  if (!response.ok) throw new ApiError(response.status, json);
  return json;
}

export const fetchViewer = async () => (await getJson<{ viewer: Viewer | null }>("/api/session")).viewer ?? null;
export const exchangeToken = async (token: string, state: string) =>
  (await send<{ viewer: Viewer }>("POST", "/api/session", { token, state })).viewer;
/** Kept in this tab's active composer only. The binding is not a credential. */
export interface DraftPickup {
  fields: AppDetail[];
  binding: string;
  unavailable?: true;
}

/** Exchanges a launch token (`#launch=`, from an app's launch link) for a session. */
export async function exchangeLaunch(token: string) {
  const result = await send<{ viewer: Viewer; draft?: DraftPickup }>("POST", "/api/session/launch", { token }, true);
  if (!result.viewer) throw new Error("launch did not return a viewer");
  return result;
}

export async function checkDraftSession(binding: string, signal?: AbortSignal) {
  const result = await send<{ match?: unknown } | null>(
    "POST",
    "/api/feedback-drafts/check",
    { binding },
    true,
    signal,
  );
  if (typeof result?.match !== "boolean") throw new Error("session check did not return a result");
  return result.match;
}

export async function fetchPrivateAppDetails(id: number, signal: AbortSignal): Promise<AppDetail[]> {
  const result = await send<{ fields: unknown }>("GET", `/api/admin/posts/${id}/app-details`, undefined, true, signal);
  const fields = parseAppDetails(result.fields);
  if (!fields) throw new Error("private details unavailable");
  return fields;
}

export async function createDraftPost(
  post: { title: string; details: string; images?: string[] },
  binding: string,
  fields: AppDetail[] | null,
) {
  const result = await send<{ post: PostDetail }>(
    "POST",
    "/api/feedback-drafts/post",
    { post, binding, includeAppDetails: Boolean(fields?.length), ...(fields?.length ? { fields } : {}) },
    true,
  );
  if (!Number.isSafeInteger(result.post?.id)) throw new Error("post not confirmed");
  return result.post;
}
export async function signOut(confirm = false) {
  const result = await send<{ viewer: null } | null>("DELETE", "/api/session", undefined, confirm);
  if (confirm && result?.viewer !== null) throw new Error("board sign-out not confirmed");
}
export const createPost = async (input: { title: string; details: string; images?: string[] }) =>
  (await send<{ post: PostDetail }>("POST", "/api/posts", input)).post;

export interface UploadedImage {
  id: string;
  width: number;
  height: number;
}

/**
 * Uploads one image as the request body, reporting progress from 0 to 1. Rejects with ApiError
 * for a refused upload (401, 413, 415, 429), or a plain Error when the connection fails or the
 * signal aborts it. XMLHttpRequest, because fetch can't report upload progress.
 */
export function uploadImage(file: Blob, onProgress: (fraction: number) => void, signal?: AbortSignal) {
  return new Promise<UploadedImage>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", onBoard("/api/images"));
    xhr.setRequestHeader("accept", "application/json");
    xhr.setRequestHeader("content-type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => {
      let body = null as (ApiError["body"] & { image?: UploadedImage }) | null;
      try {
        body = JSON.parse(xhr.responseText) as typeof body;
      } catch {
        // Not JSON: treated as a failure below.
      }
      if (xhr.status === 201 && body?.image) resolve(body.image);
      else reject(new ApiError(xhr.status, body ?? {}));
    };
    xhr.onerror = () => reject(new Error("upload failed"));
    xhr.onabort = () => reject(new Error("upload aborted"));
    signal?.addEventListener("abort", () => xhr.abort());
    xhr.send(file);
  });
}

/** An admin removes one image from a post (DELETE) or undoes that (PUT). Answers the admin view. */
export const setImageRemoved = async (postId: number, imageId: string, removed: boolean) =>
  (await send<{ post: PostDetail }>(removed ? "DELETE" : "PUT", `/api/posts/${postId}/images/${imageId}`)).post;
export const vote = (id: number, voted: boolean) =>
  send<{ voted: boolean; voteCount: number }>(voted ? "PUT" : "DELETE", `/api/posts/${id}/vote`);
/** An admin's change to a post (status, visibility, title, details). Answers the admin view. */
export const moderate = async (id: number, change: ModerationChange) =>
  (await send<{ post: PostDetail }>("PATCH", `/api/posts/${id}`, change)).post;

/** A post's comments and recorded changes, oldest first, a page of comments at a time. */
export function fetchTimeline(postId: number, cursor: string | null, signal?: AbortSignal) {
  const query = cursor ? `?${new URLSearchParams({ cursor })}` : "";
  return getJson<TimelinePage>(`/api/posts/${postId}/timeline${query}`, signal);
}
export const addComment = async (postId: number, body: string) =>
  (await send<{ comment: PostComment }>("POST", `/api/posts/${postId}/comments`, { body })).comment;
/** The author deletes their own comment. */
export const deleteComment = (id: number) => send<{ deleted: true }>("DELETE", `/api/comments/${id}`);
/** An admin hides or unhides a comment. Answers the comment and the post's admin view. */
export const setCommentHidden = (id: number, hidden: boolean) =>
  send<{ comment: PostComment; post: PostDetail }>("PATCH", `/api/comments/${id}`, { hidden });
