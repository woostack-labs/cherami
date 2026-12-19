// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { checkDraftSession, type DraftPickup } from "./api";

export interface ActiveDraft extends DraftPickup {
  id: number;
  scope: string;
}

export const currentDraftScope = () => location.pathname + location.search;

/** No persistence or restore API: a page navigation or session change discards this attempt. */
export function useDraftSession(scope: string, onLost: () => void) {
  const [pickup, setPickup] = useState<ActiveDraft | null>(null);
  const [checked, setChecked] = useState<{ id: number; signal: AbortSignal } | null>(null);
  const current = useRef<{ id: number | null; controller: AbortController } | null>(null);
  const draft = pickup?.scope === scope ? pickup : null;
  // Invalidate the previous check immediately, even for a Post already waiting for images.
  const replaceCheck = useCallback((id: number | null) => {
    current.current?.controller.abort();
    const controller = new AbortController();
    current.current = { id, controller };
    return controller;
  }, []);
  const takeDraft = useCallback(
    (next: ActiveDraft | null) => {
      const { signal } = replaceCheck(next?.id ?? null);
      setPickup(next);
      setChecked(next && !document.hidden ? { id: next.id, signal } : null);
    },
    [replaceCheck],
  );

  if (pickup && !draft) setPickup(null);

  useEffect(() => {
    if (!draft) return;
    let validation: AbortController | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const recheck = (canRetry: boolean) => {
      if (current.current?.id !== draft.id) return;
      clearTimeout(retry);
      const { signal } = (validation = replaceCheck(draft.id));
      setChecked(null);
      if (document.hidden) return;
      const request =
        typeof AbortSignal.any === "function" && typeof AbortSignal.timeout === "function"
          ? AbortSignal.any([signal, AbortSignal.timeout(10_000)])
          : signal;
      void checkDraftSession(draft.binding, request).then(
        (match) => {
          if (signal.aborted || document.hidden) return;
          if (match) setChecked({ id: draft.id, signal });
          else {
            takeDraft(null);
            onLost();
          }
        },
        () => {
          // Inconclusive: keep the composer and its edits but keep it locked. Try once more,
          // then let a focus, visibility, or network return trigger a fresh check.
          if (canRetry && !signal.aborted && !document.hidden) {
            retry = setTimeout(() => {
              if (!signal.aborted && !document.hidden) recheck(false);
            }, 1000);
          }
        },
      );
    };
    const visibility = () => recheck(true);
    const leave = () => {
      // A page kept alive by the browser's back/forward cache must not retain the draft.
      flushSync(() => takeDraft(null));
    };
    document.addEventListener("visibilitychange", visibility);
    addEventListener("pagehide", leave);
    addEventListener("focus", visibility);
    addEventListener("online", visibility);
    return () => {
      validation?.abort();
      clearTimeout(retry);
      document.removeEventListener("visibilitychange", visibility);
      removeEventListener("pagehide", leave);
      removeEventListener("focus", visibility);
      removeEventListener("online", visibility);
    };
  }, [draft, onLost, replaceCheck, takeDraft]);

  const draftVerification =
    draft && checked?.id === draft.id && !checked.signal.aborted && !document.hidden ? checked.signal : null;
  return { draft, draftVerification, takeDraft };
}
