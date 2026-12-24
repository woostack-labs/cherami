// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { useEffect, useRef, useState } from "react";
import { onBoard } from "./base";

// When the session ends on an OpenID Connect board, the sign-in page replaces the form someone was
// writing in. Its text then waits in this tab's storage, for the next person of that name to sign in.
interface Unsent {
  form: string;
  name: string | undefined;
  value: unknown;
}
const storageKey = () => `cherami:unsent:${onBoard("/")}`;
let keeping = false;

/** The session ended: an open form keeps its text as the sign-in page replaces it. */
export function keepUnsent() {
  keeping = true;
}

/** The person signed out: nothing they wrote stays. */
export function forgetUnsent() {
  keeping = false;
  try {
    sessionStorage.removeItem(storageKey());
  } catch {
    // Without storage nothing was kept.
  }
}

function readUnsent(): Unsent | null {
  try {
    return JSON.parse(sessionStorage.getItem(storageKey()) ?? "null") as Unsent | null;
  } catch {
    return null;
  }
}

/** State for a form's text, starting with what `name` left in it. A null `form` keeps nothing. */
export function useUnsent<T>(form: string | null, name: string | undefined, empty: T) {
  const [value, setValue] = useState<T>(() => {
    const kept = form ? readUnsent() : null;
    return kept?.form === form && kept?.name === name ? (kept?.value as T) : empty;
  });
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  useEffect(() => {
    if (!form) return;
    keeping = false;
    const kept = readUnsent();
    if (kept && (kept.form === form || kept.name !== name)) forgetUnsent();
    return () => {
      if (!keeping) return;
      try {
        sessionStorage.setItem(storageKey(), JSON.stringify({ form, name, value: latest.current } satisfies Unsent));
      } catch {
        // Without storage the text can't be kept.
      }
    };
  }, [form, name]);
  return [value, setValue] as const;
}
