// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { useEffect, useRef, useState } from "react";
import { useAuth } from "./auth";
import { useConfig } from "./config-context";

/**
 * A form's text. When the session ends on an OpenID Connect board, the sign-in page replaces the
 * form. The text then waits in this tab, and is back in the form once someone of that name signs in.
 * `form` names the form on this board; null keeps nothing.
 */
export function useUnsent<T>(form: string | null, empty: T) {
  const { viewer, keepsUnsent } = useAuth();
  const { basePath } = useConfig();
  const key = form && `cherami:unsent:${basePath}:${form}`;
  const name = viewer?.displayName;
  const [value, setValue] = useState<T>(() => {
    try {
      const kept = key && (JSON.parse(sessionStorage.getItem(key) ?? "null") as { name: string; value: T } | null);
      return kept && kept.name === name ? kept.value : empty;
    } catch {
      return empty;
    }
  });
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  useEffect(() => {
    if (!key) return;
    try {
      sessionStorage.removeItem(key);
    } catch {
      // Without storage there's nothing to remove.
    }
    return () => {
      if (!keepsUnsent()) return;
      try {
        sessionStorage.setItem(key, JSON.stringify({ name, value: latest.current }));
      } catch {
        // Without storage the text can't be kept.
      }
    };
  }, [key, name, keepsUnsent]);
  return [value, setValue] as const;
}
