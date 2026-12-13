import { i as WEBHOOK_EVENTS, r as parseLocation } from "./location-CF-TIg2q.js";
// src/config/defaults.ts
const DEFAULT_LABELS = {
	boardTitle: "Feedback",
	boardIntro: "Ideas and requests, and where each one stands.",
	allStatuses: "All",
	statusFilter: "Status",
	sortTop: "Top",
	sortTrending: "Trending",
	sortNew: "New",
	sortTopHint: "Most votes",
	sortTrendingHint: "Most votes this week",
	sortNewHint: "Newest first",
	sortLabel: "Sort posts",
	votes: {
		one: "vote",
		other: "votes"
	},
	backToBoard: "All feedback",
	showMore: "Show more",
	loading: "Loading posts",
	emptyTitle: "No feedback yet",
	emptyBody: "Ideas will show up here once people share them.",
	filterEmptyTitle: "Nothing in {status} right now",
	filterEmptyAction: "Show every status",
	searchLabel: "Search posts",
	searchPlaceholder: "Search posts",
	clearSearch: "Clear search",
	searchEmptyTitle: "No ideas match “{query}” yet",
	searchEmptyBody: "Try other words. If it’s new, post it so others can vote for it.",
	searchCount: {
		one: "{n} post matches “{query}”",
		other: "{n} posts match “{query}”"
	},
	searchCountMore: "Showing the first {n} posts that match “{query}”",
	notFoundTitle: "This post isn’t here",
	notFoundBody: "It may have been removed, or the link is wrong.",
	loadErrorTitle: "Couldn’t load the board",
	loadErrorBody: "Check your connection, then try again.",
	retry: "Try again",
	skipToPosts: "Skip to posts",
	postedBy: "Posted by",
	statusPrefix: "Status",
	statuses: {
		open: "Open",
		planned: "Planned",
		in_progress: "In progress",
		done: "Done",
		declined: "Declined"
	},
	signIn: "Sign in",
	signInWith: "Sign in with {app}",
	signInToVote: "Sign in to vote",
	signInToPost: "Sign in to post",
	signInPromptBody: "Use your {app} account. You’ll come straight back here.",
	notNow: "Not now",
	account: "Account",
	signedInWith: "Signed in with {app}",
	signOut: "Sign out",
	signedIn: "Signed in as {name}",
	launchNotice: "Signed in as {name}. Not you?",
	launchAnnounce: "Signed in as {name}. If that’s not you, sign out.",
	signedOut: "Signed out.",
	signingIn: "Signing you in…",
	signInAgainTitle: "Please sign in again",
	signInAgainBody: "That sign-in link expired or was already used.",
	signInUnavailableTitle: "Sign-in isn’t available right now",
	signInUnavailableBody: "You can keep reading. Try again in a moment.",
	dismiss: "Dismiss",
	newPost: "New post",
	newPostTitle: "Suggest an idea",
	titleLabel: "Title",
	titlePlaceholder: "A short summary",
	detailsLabel: "Details",
	detailsPlaceholder: "What are you trying to do? What gets in the way?",
	optional: "optional",
	postingAs: "Posting as {name}",
	post: "Post",
	posting: "Posting…",
	cancel: "Cancel",
	posted: "Posted. Thanks for the idea.",
	titleRequired: "Add a title.",
	titleTooLong: "Shorten the title to {max} characters. It has {n}.",
	detailsTooLong: "Shorten the details to {max} characters. They have {n}.",
	postRateLimited: "You’ve posted several ideas in a short time. You can post again in {wait}.",
	voteRateLimited: "You’re voting quickly. Wait a few seconds, then try again.",
	voteFailed: "Couldn’t save your vote. Check your connection, then try again.",
	postFailed: "Couldn’t post. Check your connection, then try again.",
	voteFor: "Vote for",
	voted: "Voted. {n} votes.",
	unvoted: "Vote removed. {n} votes.",
	adminRole: "Admin on this board",
	adminBadge: "Admin",
	hidden: "Hidden",
	hiddenEmptyTitle: "Nothing hidden",
	hiddenEmptyBody: "Posts you hide show up here, and you can bring them back.",
	moreFor: "More for {title}",
	editPost: "Edit post",
	editPostAction: "Edit post…",
	hidePost: "Hide from the board",
	unhidePost: "Unhide",
	editNote: "Edits keep {author} as the author.",
	save: "Save",
	saving: "Saving…",
	saved: "Saved.",
	saveFailed: "Couldn’t save your changes. Check your connection, then try again. Your edits are still here.",
	moderationFailed: "Couldn’t save that change. Check your connection, then try again.",
	statusChanged: "Status changed to {status}.",
	hiddenToast: "Hidden from the board.",
	unhiddenToast: "Back on the board.",
	undo: "Undo",
	hiddenNoticeTitle: "Hidden from the board",
	hiddenNoticeBody: {
		one: "Only admins can see this post. Its {n} {votes} is kept and counts again once it’s back.",
		other: "Only admins can see this post. Its {n} {votes} are kept and count again once it’s back."
	},
	refusedTitle: "That change wasn’t saved",
	refusedBody: "Your account can’t manage this board any more. Ask the board’s owner if that’s a mistake.",
	recordStatus: "Set to {status} by {name} on {date}.",
	recordOpen: "{status} since it was posted.",
	recordHidden: "Hidden by {name} on {date}.",
	recordUnhidden: "Unhidden by {name} on {date}.",
	recordEdited: "Edited by {name} on {date}.",
	imagesLabel: "Images",
	addImages: "Add images",
	imagesHint: "Up to {max}: JPEG, PNG, WebP or GIF, {size} each at most.",
	imagesPasteHint: "You can also paste or drop images here.",
	imagesDrop: "Drop images to add them.",
	imagesFull: "{max} of {max} added. Remove one to add another.",
	imageUploading: "Uploading, {percent}%",
	imageUploaded: "Uploaded",
	imageFailedShort: "Didn’t upload",
	removeImage: "Remove {name}",
	retryUpload: "Retry",
	retryUploadFor: "Retry uploading {name}",
	imageTooLarge: "“{name}” is over {size}, so it wasn’t added.",
	imageWrongType: "“{name}” isn’t a JPEG, PNG, WebP or GIF image, so it wasn’t added.",
	imageHeic: "“{name}” is a HEIC photo, which can’t be added. Save it as a JPEG, then add it again.",
	imagesTooMany: "Only {max} images fit, so “{name}” wasn’t added.",
	imageFailed: "“{name}” didn’t upload. Retry, or remove it.",
	imagesAdded: {
		one: "{n} image added.",
		other: "{n} images added."
	},
	imageRemoved: "Removed “{name}”.",
	imagesStillUploading: "Finishing uploads…",
	imagesNotUploaded: "One image didn’t upload. Retry it or remove it, then post.",
	imagesHeading: "Images",
	openImage: "Image {i} of {n}, enlarge",
	viewerTitle: "Image {i} of {n}",
	viewerCount: "{i} of {n}",
	previousImage: "Previous image",
	nextImage: "Next image",
	closeImage: "Close",
	imageMenuFor: "More for image {i}",
	openFullSize: "Open full size",
	removeImageAction: "Remove image",
	imageRemovedToast: "Image removed.",
	imageRestoredToast: "Image restored.",
	recordImageRemoved: "Image removed by {name} on {date}.",
	imagesCount: {
		one: "{n} image",
		other: "{n} images"
	},
	commentsCount: {
		one: "{n} comment",
		other: "{n} comments"
	},
	commentsHeading: "Comments",
	commentsEmpty: "No comments yet.",
	commentsShowMore: "Show more comments",
	commentsLoadError: "Couldn’t load the comments. Check your connection, then try again.",
	commentLabel: "Add a comment",
	commentPlaceholder: "Add a comment",
	commentSubmit: "Comment",
	commentSending: "Sending…",
	commentRequired: "Write something first.",
	commentTooLong: "Shorten your comment to {max} characters. It has {n}.",
	commentRateLimited: "You’ve commented several times in a short time. You can comment again in {wait}.",
	commentFailed: "Couldn’t send your comment. Check your connection, then try again. Your text is still here.",
	commentAdded: "Comment added.",
	signInToComment: "Sign in to comment",
	commentsSignInBody: "Use your {app} account to join in.",
	commentsAuthorsOnly: "Only {author} and the team can comment here.",
	commentsAdminsOnly: "Only the team can comment here.",
	commentsClosed: "Comments are closed.",
	lockComments: "Lock comments",
	unlockComments: "Unlock comments",
	commentsLockedToast: "Comments locked.",
	commentsUnlockedToast: "Comments unlocked.",
	commentMenuFor: "More for {name}’s comment",
	hideComment: "Hide comment",
	unhideComment: "Unhide",
	commentHiddenToast: "Comment hidden.",
	commentUnhiddenToast: "Comment is back.",
	deleteCommentAction: "Delete…",
	deleteCommentTitle: "Delete your comment?",
	deleteCommentBody: "It will be gone for everyone. This can’t be undone.",
	deleteComment: "Delete",
	deletingComment: "Deleting…",
	commentDeletedToast: "Comment deleted.",
	deleteCommentFailed: "Couldn’t delete your comment. Check your connection, then try again.",
	commentHiddenBy: "Hidden by {name} on {date}. Only admins see it.",
	timelineStatus: "{name} marked this {status}",
	timelineCommentsLocked: "{name} closed comments",
	timelineCommentsUnlocked: "{name} reopened comments",
	timelineEdited: "{name} edited the post",
	timelineHidden: "{name} hid this post from the board",
	timelineUnhidden: "{name} put this post back on the board",
	timelineCommentHidden: "{name} hid a comment by {author}",
	timelineCommentUnhidden: "{name} unhid a comment by {author}",
	timelineImageRemoved: "{name} removed an image",
	timelineAdminOnly: "Only admins see this."
};
// src/config/types.ts
/** The five fixed post statuses. Hosts rename them through `labels.statuses`. */
const STATUSES = [
	"open",
	"planned",
	"in_progress",
	"done",
	"declined"
];
/** Top: most votes. Trending: most votes in the last 7 days. New: newest first. */
const SORTS = [
	"top",
	"trending",
	"new"
];
/** The modes that turn comments on. */
const COMMENT_MODES = [
	"signed-in",
	"authors",
	"admins"
];
// src/config/resolve.ts
const DEFAULT_ALGORITHMS = ["RS256", "ES256"];
const ASYMMETRIC = /^(RS|PS|ES)(256|384|512)$|^EdDSA$|^Ed25519$/;
const isUrl = (path) => /^(https?:)?\/\//.test(path) || path.startsWith("data:");
/** Where brand files are served from: local files in the config's folder are copied here. */
const BRAND_PREFIX = "/brand/";
/**
* The public URL of a brand asset in the config: an absolute URL stays as it is, and a local file
* is served from /brand/ under its file name (the build copies it there).
*/
function brandUrl(path) {
	return isUrl(path) ? path : `${BRAND_PREFIX}${path.split(/[\\/]/).pop()}`;
}
/** The local files a config asks to serve from /brand/: logo, favicon, theme, custom CSS and `files`. */
function brandFiles(config) {
	return [
		config.logo?.src,
		config.logo?.srcDark,
		config.favicon,
		config.theme,
		config.customCss,
		...config.files ?? []
	].filter((path) => typeof path === "string" && !isUrl(path));
}
/** Type helper for `cherami.config.ts`. */
function defineConfig(config) {
	return config;
}
/**
* The board's location from its config: `url`, or `origin` (the earlier setting, for a board at
* the root of its host). Null when the config sets neither.
*/
function configLocation(config) {
	if (config.url !== void 0 && config.origin !== void 0) throw new Error("cherami: set the board's address in `url` or `origin`, not both");
	if (config.url !== void 0) return parseLocation(config.url, "url");
	if (config.origin === void 0 || config.origin === "") return null;
	const location = parseLocation(config.origin, "origin");
	if (location.basePath) throw new Error(`cherami: \`origin\` can't have a path; to serve the board under one, set \`url: "${location.url}"\` instead`);
	return location;
}
/**
* Resolves a host config into the board config. `assetUrl` maps a config asset path to the URL
* it is served from (the build copies local assets under /brand/); a path from the root of the
* host is moved under the board's base path.
*/
function resolveConfig(config, assetUrl = (path) => path) {
	const labels = config.labels ?? {};
	const location = configLocation(config);
	const origin = location?.origin ?? null;
	const basePath = location?.basePath ?? "";
	const ignored = ignoredOptions(config);
	const asset = (path) => {
		const url = assetUrl(path);
		return url.startsWith("/") && !url.startsWith("//") ? `${basePath}${url}` : url;
	};
	return {
		origin,
		url: location?.url ?? null,
		basePath,
		host: config.host ? resolveHost(config.host, origin) : null,
		signIn: config.host && origin ? {
			appName: config.host.name ?? config.name,
			url: config.host.signInUrl,
			origin,
			...config.host.autoSignIn === true ? { auto: true } : {}
		} : null,
		theme: config.theme ? asset(config.theme) : null,
		customCss: config.customCss ? asset(config.customCss) : null,
		mcp: config.mcp ?? true,
		...ignored.length > 0 ? { ignored } : {},
		...config.webhooks !== void 0 ? { webhooks: resolveWebhooks(config.webhooks, location) } : {},
		images: config.images ?? false,
		...config.comments !== void 0 && config.comments !== false ? { comments: checkComments(config.comments) } : {},
		name: config.name,
		label: config.label ?? null,
		logo: config.logo ? {
			src: asset(config.logo.src),
			srcDark: config.logo.srcDark ? asset(config.logo.srcDark) : null,
			alt: config.logo.alt ?? ""
		} : null,
		favicon: config.favicon ? asset(config.favicon) : null,
		backLink: config.backLink ?? null,
		...config.newPostNote ? { newPostNote: checkNewPostNote(config.newPostNote) } : {},
		colorScheme: config.colorScheme ?? "system",
		labels: {
			...DEFAULT_LABELS,
			...withoutPoweredBy(labels),
			votes: {
				...DEFAULT_LABELS.votes,
				...labels.votes
			},
			imagesAdded: {
				...DEFAULT_LABELS.imagesAdded,
				...labels.imagesAdded
			},
			imagesCount: {
				...DEFAULT_LABELS.imagesCount,
				...labels.imagesCount
			},
			commentsCount: {
				...DEFAULT_LABELS.commentsCount,
				...labels.commentsCount
			},
			searchCount: {
				...DEFAULT_LABELS.searchCount,
				...labels.searchCount
			},
			hiddenNoticeBody: typeof labels.hiddenNoticeBody === "string" ? {
				one: labels.hiddenNoticeBody,
				other: labels.hiddenNoticeBody
			} : {
				...DEFAULT_LABELS.hiddenNoticeBody,
				...labels.hiddenNoticeBody
			},
			statuses: {
				...DEFAULT_LABELS.statuses,
				...labels.statuses
			}
		}
	};
}
function resolveHost(host, origin) {
	if (!origin) throw new Error("cherami: `host` needs `url`, the board's public address (the token audience)");
	if (!host.signInUrl.includes("{returnTo}")) throw new Error("cherami: `host.signInUrl` must contain {returnTo}, where the board puts its return URL");
	if (host.jwksUrl !== void 0 && !URL.canParse(host.jwksUrl)) throw new Error("cherami: `host.jwksUrl` is not a valid URL");
	const algorithms = host.algorithms ?? DEFAULT_ALGORITHMS;
	const unsafe = algorithms.filter((alg) => !ASYMMETRIC.test(alg));
	if (algorithms.length === 0 || unsafe.length > 0) throw new Error(`cherami: \`host.algorithms\` accepts public-key algorithms only (got ${unsafe.join(", ") || "none"})`);
	return {
		jwksUrl: host.jwksUrl ?? null,
		issuer: host.issuer ?? null,
		algorithms,
		adminUserIds: host.adminUserIds ?? []
	};
}
/** The `comments` setting, when it's one of the modes. */
function checkComments(comments) {
	if (!COMMENT_MODES.includes(comments)) throw new Error(`cherami: \`comments\` must be false, "signed-in", "authors" or "admins" (got ${JSON.stringify(comments)})`);
	return comments;
}
/** The New post note, as written, once its link is a full http(s) address. */
function checkNewPostNote(note) {
	const href = note.link?.href;
	if (href !== void 0 && !(URL.canParse(href) && /^https?:$/.test(new URL(href).protocol))) throw new Error("cherami: `newPostNote.link.href` must be a full http(s) address, such as https://example.com/issues");
	return note;
}
const LOOPBACK = /* @__PURE__ */ new Set([
	"localhost",
	"127.0.0.1",
	"[::1]"
]);
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
/**
* The config's webhooks, checked: each `url` is https (or, for a board on localhost in dev, a
* localhost URL over http), `events` are known ones, and `secret` names an environment variable.
* Errors name the webhook by its place in the list and its URL's host.
*/
function resolveWebhooks(webhooks, board) {
	if (!Array.isArray(webhooks)) throw new Error("cherami: `webhooks` must be a list, such as [{ url, secret }]");
	const local = board !== null && LOOPBACK.has(new URL(board.origin).hostname);
	return webhooks.map((webhook, index) => {
		const parsed = typeof webhook?.url === "string" && URL.canParse(webhook.url) ? new URL(webhook.url) : null;
		const name = `\`webhooks[${index}]\`${parsed ? ` (${parsed.host})` : ""}`;
		if (!parsed || !/^https?:$/.test(parsed.protocol)) throw new Error(`cherami: ${name} needs a \`url\`, a full https address such as https://hooks.example.com/cherami`);
		if (parsed.username || parsed.password) throw new Error(`cherami: ${name} can't have a user name or password in its \`url\``);
		if (parsed.protocol !== "https:" && !(local && LOOPBACK.has(parsed.hostname))) throw new Error(`cherami: ${name} must use https. Only a board on localhost can send to a localhost URL over http, for development.`);
		const secret = webhook.secret;
		if (typeof secret !== "string" || !ENV_NAME.test(secret)) throw new Error(`cherami: ${name} needs \`secret\`, the name of the environment variable holding its secret, such as "CHERAMI_WEBHOOK_SECRET", never the secret itself`);
		let events = null;
		if (webhook.events !== void 0) {
			const known = WEBHOOK_EVENTS;
			const unknown = Array.isArray(webhook.events) ? webhook.events.filter((event) => !known.includes(event)) : [];
			if (!Array.isArray(webhook.events) || webhook.events.length === 0 || unknown.length > 0) {
				const problem = unknown.length ? `has unknown \`events\` (${unknown.join(", ")})` : "has no `events`";
				throw new Error(`cherami: ${name} ${problem}. List some of ${WEBHOOK_EVENTS.join(", ")}, or leave \`events\` out for all of them.`);
			}
			events = [...new Set(webhook.events)];
		}
		return {
			url: parsed.href,
			events,
			secret
		};
	});
}
/** The subset of the board config sent to the browser. */
function publicConfig(board) {
	const { origin: _origin, url: _url, host: _host, theme: _theme, customCss: _customCss, mcp: _mcp, ignored: _ignored, webhooks: _webhooks, ...rest } = board;
	return rest;
}
/** The deprecated `labels.poweredBy`, dropped: the notice's text is fixed. */
function withoutPoweredBy(labels) {
	const { poweredBy: _poweredBy, ...rest } = labels;
	return rest;
}
/** Options a config sets that no longer do anything (deprecated, kept so old configs still compile). */
function ignoredOptions(config) {
	return [...config.poweredBy !== void 0 ? ["poweredBy"] : [], ...config.labels?.poweredBy !== void 0 ? ["labels.poweredBy"] : []];
}
export { publicConfig as a, SORTS as c, defineConfig as i, STATUSES as l, brandUrl as n, resolveConfig as o, configLocation as r, COMMENT_MODES as s, brandFiles as t, DEFAULT_LABELS as u };
