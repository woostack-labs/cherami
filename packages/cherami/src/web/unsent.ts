// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { useEffect, useRef, useState } from "react";
import { onBoard } from "./base";

// When the session ends on an OpenID Connect board, the sign-in page replaces the form someone was
// writing in. Its text then waits in this tab's storage, until the same person signs in again.
interface Unsent {
  form: string;
  person: number;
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

/** State for a form's text, starting with what `person` left in it. Without a `form` or `person` it keeps nothing. */
export function useUnsent<T>(form: string | null, person: number | undefined, empty: T) {
  const [value, setValue] = useState<T>(() => {
    const kept = readUnsent();
    return kept && kept.form === form && kept.person === person ? (kept.value as T) : empty;
  });
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  useEffect(() => {
    if (!form) return;
    keeping = false;
    const kept = readUnsent();
    if (kept && (kept.form === form || kept.person !== person)) forgetUnsent();
    return () => {
      if (!keeping || person === undefined) return;
      try {
        sessionStorage.setItem(storageKey(), JSON.stringify({ form, person, value: latest.current } satisfies Unsent));
      } catch {
        // Without storage the text can't be kept.
      }
    };
  }, [form, person]);
  return [value, setValue] as const;
}
