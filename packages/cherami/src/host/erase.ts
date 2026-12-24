// SPDX-License-Identifier: MIT
// MIT, not the AGPL, so the host app that runs it isn't covered by the AGPL: see LICENSE.
// What `erasePerson` in `cherami/host` and the board's erase route share.

/** The `typ` header that marks an erase token. The board accepts it only for erasing, and nothing else for that. */
export const ERASE_TOKEN_TYPE = "cherami-erase+jwt";
/** Longest lifetime an erase token may have, in seconds. */
export const MAX_ERASE_LIFETIME = 60;
/** The route, relative to the board's address. */
export const ERASE_PATH = "/erase-person";
