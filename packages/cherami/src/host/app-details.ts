// SPDX-License-Identifier: MIT
// Both the host SDK and the board validate the same literal, ordered fields.
export interface AppDetail {
  label: string;
  value: string;
}

export const DRAFT_REGISTRATION_TYPE = "cherami-draft-registration+jwt";
export const DRAFT_REGISTRATION_PATH = "/feedback-drafts/register";
export const DRAFT_REGISTRATION_MAX_BYTES = 8192;

const LABEL = /^[a-z0-9](?:[a-z0-9 ._/-]{0,30}[a-z0-9])?$/i;
const DISALLOWED = /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}]/u;

/** Returns a canonical copy. Empty is valid, but nothing is clipped or silently dropped. */
export function parseAppDetails(input: unknown): AppDetail[] | null {
  if (!Array.isArray(input) || input.length > 6) return null;
  const result: AppDetail[] = [];
  const labels = new Set<string>();
  for (const field of input) {
    if (!field || typeof field !== "object" || Object.keys(field).length !== 2) return null;
    const { label, value } = field as Partial<AppDetail>;
    if (typeof label !== "string" || !LABEL.test(label) || DISALLOWED.test(label)) return null;
    const key = label.toLowerCase();
    if (
      labels.has(key) ||
      typeof value !== "string" ||
      !value.trim() ||
      [...value].length > 120 ||
      DISALLOWED.test(value)
    )
      return null;
    labels.add(key);
    result.push({ label, value });
  }
  return new TextEncoder().encode(JSON.stringify(result)).length <= 2048 ? result : null;
}
