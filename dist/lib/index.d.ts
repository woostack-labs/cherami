import { a as CommentsSetting, h as WebhookConfig, i as CheramiConfig, m as Status, o as HostConfig, p as Sort, s as Labels, t as BoardConfig, u as ResolvedHost } from "./types-DJDr9oVb.js";
import { i as Env, n as Assets, r as BoardInputs, t as Adapters } from "./board-X2cFmfKt.js";
import { a as SignInUnavailable, i as Launch, n as Handoff, o as VerifiedUser, r as InvalidHandoff, t as AuthAdapter } from "./auth-CohercnT.js";
import { A as PostSummary, C as ModerationEvent, D as PostImage, E as PostDetail, M as TimelineEvent, N as TimelinePage, O as PostInput, S as ModerationChange, T as PostComment, _ as TimelineEventRecord, a as IMAGE_DELETE_AFTER, b as DraftRegistration, c as ImageRecord, d as InvalidImages, f as NewImage, g as TRENDING_WINDOW, h as TIMELINE_EVENTS_MAX, i as Database, j as TimelineEntry, k as PostPage, l as ImageRecords, m as SessionRecord, n as CommentRecord, o as IMAGE_UNDO_WINDOW, p as PostQuery, r as CommentRecords, s as IMAGE_UPLOAD_TTL, t as CommentPostState, u as InvalidCursor, v as AppDetailsRecords, w as PUBLIC_EVENT_KINDS, x as CommentPage, y as DraftKey } from "./database-CLh-WPbe.js";
import { t as AppDetail } from "./app-details-B4YrM1HQ.js";
import { n as JSONWebKeySet } from "./types-DJqhbsBv.js";
import { n as StoredFile, r as r2Storage, t as FileStorage } from "./storage-D9S1RYST.js";
/**
 * A host's board Worker: `export default createWorker(config)` in the host's Worker entry.
 * The config is the host's `cherami.config.ts`, checked once when the Worker starts. Local brand
 * files are served from /brand/, where `cherami build` copies them beside the prebuilt UI.
 * Pass `adapters` to replace the built-in D1 database or signed-token sign-in. It's the Cloudflare
 * entry to the same routes `createHandler` serves anywhere else.
 */
export declare function createWorker(config: CheramiConfig, adapters?: Adapters): ExportedHandler<Env>;
/** What a platform can pass with each request. Both are optional. */
interface RequestContext {
  /** Keeps background work going after the response. Without it, that work runs unawaited. */
  waitUntil?(promise: Promise<unknown>): void;
  /** The client's IP address, for the per-address rate limits on sign-in and `/mcp`. */
  clientIp?: string | null;
}
/** A board on any platform: a standard Request in, a Response out. */
type BoardHandler = (request: Request, context?: RequestContext) => Promise<Response>;
/**
 * The board as a platform-neutral handler, for a platform entry to serve: `createWorker` on
 * Cloudflare and `serve` in `cherami/node` are built on it. The config is checked once, here.
 * `inputs` are the board's database, sign-in, static files and file storage, or a function making
 * them for the resolved config.
 */
export declare function createHandler(config: CheramiConfig, inputs: BoardInputs | ((config: BoardConfig) => BoardInputs)): BoardHandler;
/**
 * Options for `jwtAuth`: the board's address (the token audience), its resolved `host` config, and
 * what verifies tokens: `secret`, the shared secret the app signs HS256 tokens with (the board's
 * `CHERAMI_SECRET`), and the host's public keys, from `keys` given in-process or fetched from
 * `host.jwksUrl`. At least one is needed. With both, each verifies only its own algorithms.
 */
type JwtAuthOptions = {
  host: ResolvedHost;
  keys?: () => Promise<JSONWebKeySet>;
  /** The shared secret, at least 32 bytes, used as it is (never decoded). Never put it in the config. */
  secret?: string;
} & ({
  /**
   * The board's address, `url` in the board config (`board.url` in an adapter factory), such as
   * "https://example.com/feedback": the audience every token must name exactly.
   */
  url: string;
  origin?: never;
} | {
  /** The earlier name for `url`, for a board at the root of its host: `board.origin`. */
  origin: string;
  url?: never;
});
/**
 * The built-in auth adapter: the host's server signs a short-lived JWT for a signed-in user, and
 * the board verifies it with the shared secret (HS256) or against the host's public keys. Admins
 * are listed by host user ID. A host that runs the board in its own Worker either shares the
 * secret, or passes `keys` so the board never fetches its own domain; keys are cached and reloaded
 * for an unknown key ID like fetched keys. A secret under 32 bytes is refused here, at start-up.
 */
export declare function jwtAuth(options: JwtAuthOptions): AuthAdapter;
/**
 * The built-in database adapter: Cloudflare D1. Its schema lives in ./migrations (applied with
 * `wrangler d1 migrations apply`); `posts.vote_count` is kept in step with `votes` by triggers,
 * `moderation_events` records who changed a post's status, visibility or text, and when, and
 * `post_images` holds uploaded images' records (and who removed one, and when).
 */
export declare function d1Database(db: D1Database): Database;
type Value = string | number | bigint | boolean | null | ArrayBuffer | Uint8Array | Date;
type Statement = {
  sql: string;
  args: Value[];
};
type ResultSet = {
  rows: ArrayLike<unknown>;
  rowsAffected: number;
};
/**
 * The part of a `@libsql/client` Client the adapter uses, so this package needn't depend on it.
 * `createClient` from `@libsql/client` (Node) or `@libsql/client/web` returns one.
 */
interface LibsqlClient {
  execute(statement: Statement): Promise<ResultSet>;
  batch(statements: Statement[], mode: "write"): Promise<ResultSet[]>;
}
/**
 * The libSQL database adapter, for a local SQLite file or a Turso database. It runs the D1
 * adapter's SQL (the two are both SQLite) and uses the same migrations, applied with
 * `cherami migrate`. A batch is one write transaction, as in D1.
 */
export declare function libsqlDatabase(client: LibsqlClient): Database;
type Row = Record<string, unknown>;
interface Result {
  rows: Row[];
  rowCount: number | null;
  fields: {
    name: string;
    dataTypeID: number;
  }[];
}
/** A connection or pool that runs one statement, as `pg` does (`$1`, `$2`… parameters). */
interface PostgresQueryable {
  query(text: string, values?: unknown[]): Promise<Result>;
}
/**
 * The part of a `pg` Pool the adapter uses, so this package needn't depend on it: `new Pool()`
 * from `pg`, or the Pool of `@neondatabase/serverless`, which has the same API.
 */
interface PostgresPool extends PostgresQueryable {
  connect(): Promise<PostgresQueryable & {
    release(destroy?: boolean | Error): void;
  }>;
}
/**
 * The Postgres database adapter, for Neon, Supabase or any Postgres, over a `pg` Pool. Its schema
 * lives in ./migrations, the same tables as the SQLite migrations, applied with `cherami migrate`.
 * It never names a prepared statement, so it works through transaction-mode poolers (Neon's
 * pooled URL, Supabase's pooler). Writes that must happen together run in one transaction.
 */
export declare function postgresDatabase(pool: PostgresPool): Database;
export { type Adapters, type AppDetail, type AppDetailsRecords, type Assets, type AuthAdapter, type BoardConfig, type BoardHandler, type BoardInputs, type CheramiConfig, type CommentPage, type CommentPostState, type CommentRecord, type CommentRecords, type CommentsSetting, type Database, type DraftKey, type DraftRegistration, type Env, type FileStorage, type Handoff, type HostConfig, IMAGE_DELETE_AFTER, IMAGE_UNDO_WINDOW, IMAGE_UPLOAD_TTL, type ImageRecord, type ImageRecords, InvalidCursor, InvalidHandoff, InvalidImages, type JwtAuthOptions, type Labels, type Launch, type LibsqlClient, type ModerationChange, type ModerationEvent, type NewImage, PUBLIC_EVENT_KINDS, type PostComment, type PostDetail, type PostImage, type PostInput, type PostPage, type PostQuery, type PostSummary, type PostgresPool, type PostgresQueryable, type RequestContext, type SessionRecord, SignInUnavailable, type Sort, type Status, type StoredFile, TIMELINE_EVENTS_MAX, TRENDING_WINDOW, type TimelineEntry, type TimelineEvent, type TimelineEventRecord, type TimelinePage, type VerifiedUser, type WebhookConfig, r2Storage };