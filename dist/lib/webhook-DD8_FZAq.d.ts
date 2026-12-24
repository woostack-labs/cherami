/** Every event a board sends. A webhook without `events` gets all of them, including later ones. */
declare const WEBHOOK_EVENTS: readonly ["post.created", "post.edited", "post.status_changed", "post.hidden", "post.unhidden", "image.removed", "comment.created", "comment.deleted", "comment.hidden", "comment.unhidden"];
type WebhookEventType = (typeof WEBHOOK_EVENTS)[number];
type Status = "open" | "planned" | "in_progress" | "done" | "declined";
/** The post an event is about: the API's post, with its page on the board. */
interface WebhookPost {
  id: number;
  title: string;
  details: string;
  status: Status;
  voteCount: number;
  author: {
    displayName: string;
  };
  createdAt: string;
  updatedAt: string;
  /** Whether it's hidden from the board. Events for hidden posts are sent too. */
  hidden: boolean;
  /** How many images it has, not counting removed ones. Absent when it has none. */
  imageCount?: number;
  /** How many visible comments it has, on a board with comments. Absent when it has none. */
  commentCount?: number;
  /** There, as true, when an admin locked its comments. */
  commentsLocked?: true;
  /** Its images, with full URLs. A hidden post's images are served to admins only. Absent when it has none. */
  images?: Array<{
    id: string;
    url: string;
    width: number;
    height: number;
  }>;
  /** The post's page on the board. */
  url: string;
}
/** The comment a comment event is about. */
interface WebhookComment {
  id: number;
  /** Plain text, up to 2,000 characters. */
  body: string;
  /** Who wrote it, with your app's ID for them and whether they're one of the board's admins. */
  author: {
    displayName: string;
    hostUserId: string;
    admin: boolean;
  };
  createdAt: string;
  /** Whether an admin hid it. Events for hidden comments are sent too. */
  hidden: boolean;
}
/** Who made the change: the signed-in person, with your app's ID for them. */
interface WebhookActor {
  displayName: string;
  /** Their user ID in your app (the sign-in token's `sub`). */
  hostUserId: string;
  /** Whether they're one of the board's admins. */
  admin: boolean;
}
/** What a webhook's POST body holds: one event, as JSON. */
interface WebhookPayload {
  /** The event's ID, the same as its `webhook-id` header and the same on every attempt. */
  id: string;
  type: WebhookEventType;
  /** When it happened, as an ISO 8601 date. */
  timestamp: string;
  /** The board: its name and its address (`url` in its config). */
  board: {
    name: string;
    url: string;
  };
  post: WebhookPost;
  /** On `post.status_changed`: the status before the change. */
  previousStatus?: Status;
  /** On `image.removed`: the image an admin removed. */
  image?: {
    id: string;
  };
  /**
   * On comment events: the comment. On `comment.deleted`, as it was before it was deleted; on
   * `comment.hidden` and `comment.unhidden`, as it is after.
   */
  comment?: WebhookComment;
  actor: WebhookActor;
}
/** A webhook request that isn't from the board: a missing header, an old timestamp, a body that's too long or a wrong signature. */
declare class WebhookVerificationError extends Error {
  name: string;
}
/**
 * Checks that a webhook request came from your board, and returns its event. `secret` is the
 * webhook's secret (the value of the environment variable its `secret` names). It reads the
 * request's body, so pass the request as received. Throws `WebhookVerificationError` when a
 * header is missing or too long, the timestamp is more than 5 minutes from now, the body is over
 * 256 KB (more than any event), or no signature matches: then answer 401 and ignore the request. Any Standard Webhooks library checks the same
 * signatures. The headers are checked before the body is read, the body is signed once, and at
 * most the first 10 signatures in `webhook-signature` are compared, so a forged request costs
 * no more than a real one.
 */
declare function verifyWebhook(request: Request, secret: string): Promise<WebhookPayload>;
export { WebhookPayload as a, verifyWebhook as c, WebhookEventType as i, WebhookActor as n, WebhookPost as o, WebhookComment as r, WebhookVerificationError as s, WEBHOOK_EVENTS as t };