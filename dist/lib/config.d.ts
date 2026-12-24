import { a as CommentsSetting, c as NewPostNote, d as SORTS, f as STATUSES, g as OidcConfig, h as WebhookConfig, i as CheramiConfig, l as PublicConfig, m as Status, n as BrandAsset, o as HostConfig, p as Sort, r as COMMENT_MODES, s as Labels, t as BoardConfig } from "./types-DJDr9oVb.js";
/** Type helper for `cherami.config.ts`. */
export declare function defineConfig(config: CheramiConfig): CheramiConfig;
/**
 * Resolves a host config into the board config. `assetUrl` maps a config asset path to the URL
 * it is served from (the build copies local assets under /brand/); a path from the root of the
 * host is moved under the board's base path.
 */
export declare function resolveConfig(config: CheramiConfig, assetUrl?: (path: string) => string): BoardConfig;
/** The subset of the board config sent to the browser. */
export declare function publicConfig(board: BoardConfig): PublicConfig;
export declare const DEFAULT_LABELS: Labels;
export { type BoardConfig, type BrandAsset, COMMENT_MODES, type CheramiConfig, type CommentsSetting, type HostConfig, type Labels, type NewPostNote, type OidcConfig, type PublicConfig, SORTS, STATUSES, type Sort, type Status, type WebhookConfig };