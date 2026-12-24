// src/host/webhook.ts
/** Every event a board sends. A webhook without `events` gets all of them, including later ones. */
const WEBHOOK_EVENTS = [
	"post.created",
	"post.edited",
	"post.status_changed",
	"post.hidden",
	"post.unhidden",
	"image.removed",
	"comment.created",
	"comment.deleted",
	"comment.hidden",
	"comment.unhidden"
];
const PREFIX = "whsec_";
/** How far a signature's timestamp may be from now, in seconds, as the Standard Webhooks libraries allow. */
const TOLERANCE = 300;
/**
* A webhook secret's key: the secret is `whsec_` (optional) and base64, and its key is the decoded
* bytes, as every Standard Webhooks library reads it. Null when it isn't base64 or is too short.
*/
function webhookKey(secret) {
	const encoded = secret.trim().replace(/^whsec_/, "");
	if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) || encoded.length % 4 !== 0) return null;
	const key = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
	return key.length >= 24 ? key : null;
}
const hmacKey = (key) => crypto.subtle.importKey("raw", key, {
	name: "HMAC",
	hash: "SHA-256"
}, false, ["sign"]);
const signedContent = (id, timestamp, body) => new TextEncoder().encode(`${id}.${timestamp}.${body}`);
/**
* The `webhook-signature` header for a message: `v1,<base64 HMAC-SHA256>`. `timestamp` is in
* seconds, as sent in `webhook-timestamp`.
*/
async function signWebhook(key, id, timestamp, body) {
	const signature = await crypto.subtle.sign("HMAC", await hmacKey(key), signedContent(id, timestamp, body));
	return `v1,${btoa(String.fromCharCode(...new Uint8Array(signature)))}`;
}
/** A webhook request that isn't from the board: a missing header, an old timestamp, a body that's too long or a wrong signature. */
var WebhookVerificationError = class extends Error {
	name = "WebhookVerificationError";
};
/** The most `webhook-signature` entries checked (more are ignored), and the longest headers accepted. */
const MAX_SIGNATURES = 10;
const MAX_ID_LENGTH = 256;
const MAX_SIGNATURE_HEADER = 1024;
/** The most bytes read of a body: several times the largest event a board sends. */
const MAX_BODY = 262144;
/** The request's body as text, or null when it's over `MAX_BODY`. */
async function readBody(request) {
	if (request.bodyUsed) throw new TypeError("cherami/host: the webhook request's body was already read");
	if (!request.body) return "";
	const reader = request.body.getReader();
	const decoder = new TextDecoder();
	let text = "";
	let size = 0;
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > MAX_BODY) {
			await reader.cancel().catch(() => {});
			return null;
		}
		text += decoder.decode(value, { stream: true });
	}
	return text + decoder.decode();
}
/** Whether two strings are equal, taking the same time wherever they differ. */
function sameText(a, b) {
	if (a.length !== b.length) return false;
	let difference = 0;
	for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return difference === 0;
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
async function verifyWebhook(request, secret) {
	const key = webhookKey(secret);
	if (!key) throw new TypeError(`cherami/host: the webhook secret must be ${PREFIX} and base64, with at least 24 bytes`);
	const id = request.headers.get("webhook-id");
	const timestamp = request.headers.get("webhook-timestamp");
	const signatures = request.headers.get("webhook-signature");
	if (!id || !timestamp || !signatures) throw new WebhookVerificationError("Missing webhook headers");
	if (id.length > MAX_ID_LENGTH || signatures.length > MAX_SIGNATURE_HEADER) throw new WebhookVerificationError("Webhook headers are too long");
	const seconds = Number(timestamp);
	if (!/^\d{1,12}$/.test(timestamp) || Math.abs(Date.now() / 1e3 - seconds) > TOLERANCE) throw new WebhookVerificationError("Webhook timestamp is too old or too new");
	const body = await readBody(request);
	if (body === null) throw new WebhookVerificationError("Webhook body is too long");
	const expected = await signWebhook(key, id, seconds, body);
	if (!signatures.split(" ").slice(0, MAX_SIGNATURES).some((signature) => sameText(signature, expected))) throw new WebhookVerificationError("No matching webhook signature");
	return JSON.parse(body);
}
// src/config/location.ts
const SEGMENT_CHARACTER = /[A-Za-z0-9._-]/;
const describe = (character) => character === " " ? "a space" : /\s/.test(character) ? "a whitespace character" : `"${character}"`;
const ESCAPED_SEPARATOR = /%2f|%5c/i;
/**
* Turns the location setting into the board's origin and base path. It must be an http(s) URL
* with no query, fragment or user info; a path is optional, made of segments of letters, digits,
* `-`, `_` and `.` (no `.` or `..` segments, no empty ones), and a trailing slash is dropped. Throws
* a message naming `label` and, for a character it refuses, that character.
*/
function parseLocation(value, label = "url") {
	const fail = (why) => {
		throw new Error(`cherami: \`${label}\` ${why}, such as https://feedback.example.com or https://example.com/feedback`);
	};
	if (typeof value !== "string" || !URL.canParse(value)) fail("must be the board's address");
	const url = new URL(value);
	if (url.protocol !== "https:" && url.protocol !== "http:") fail("must be an http(s) address");
	if (url.username || url.password) fail("can't have user info");
	if (url.search || url.hash || /[?#]/.test(value)) fail("can't have a query or fragment");
	if (value.includes("\\")) fail("can't have a backslash");
	const written = value.replace(/^[a-z]+:\/\/[^/]*/i, "").replace(/\/+$/, "");
	const segments = written ? written.slice(1).split("/") : [];
	if (written && !written.startsWith("/")) fail("must be the board's address");
	for (const segment of segments) {
		if (segment === "") fail("has an empty path segment (two slashes in a row)");
		if (segment === "." || segment === "..") fail(`has a "${segment}" path segment`);
		const bad = [...segment].find((character) => !SEGMENT_CHARACTER.test(character));
		if (bad !== void 0) fail(`has ${describe(bad)} in its path; a path may only have letters, digits, "-", "_" and "."`);
	}
	const basePath = url.pathname.replace(/\/+$/, "");
	return {
		origin: url.origin,
		basePath,
		url: `${url.origin}${basePath}`
	};
}
/**
* Whether a URL is on the board: exactly its origin (scheme, host and port), no user info, and a
* path that is the base path or under it, matched by whole segments and case (a board at
* /feedback doesn't contain /feedbackx or /Feedback). A path with an escaped slash or backslash is
* never on the board. `..` can't climb out: the URL parser has already resolved it.
*/
function isOnBoard(url, location) {
	if (typeof url === "string" && !URL.canParse(url)) return false;
	const parsed = new URL(url);
	if (parsed.origin !== location.origin || parsed.username || parsed.password) return false;
	if (ESCAPED_SEPARATOR.test(parsed.pathname)) return false;
	const { basePath } = location;
	return basePath === "" || parsed.pathname === basePath || parsed.pathname.startsWith(`${basePath}/`);
}
/**
* A board cookie's full name and `Path`. At the root of its host it's `__Host-<name>` with
* `Path=/`: HTTPS only and pinned to the exact host. Under a path, `__Host-` would require
* `Path=/` and send the cookie with every request to the rest of the site, so it's
* `__Secure-<name>` instead, with the board's path and a trailing slash, such as `/feedback/`.
*/
const cookieScope = (cookie, basePath = "") => basePath ? {
	name: `__Secure-${cookie}`,
	path: `${basePath}/`
} : {
	name: `__Host-${cookie}`,
	path: "/"
};
export { WebhookVerificationError as a, webhookKey as c, WEBHOOK_EVENTS as i, isOnBoard as n, signWebhook as o, parseLocation as r, verifyWebhook as s, cookieScope as t };
