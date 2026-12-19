// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { useCallback, useEffect, useState } from "react";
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
  const [checked, setChecked] = useState<number | null>(null);
  const draft = pickup?.scope === scope ? pickup : null;
  const takeDraft = useCallback((next: ActiveDraft | null) => {
    setPickup(next);
    setChecked(next && !document.hidden ? next.id : null);
  }, []);

  if (pickup && !draft) setPickup(null);

  useEffect(() => {
    if (!draft) return;
    let validation: AbortController | undefined;
    const visibility = () => {
      validation?.abort();
      if (document.hidden) {
        // Hide values before the tab can be presented again, without discarding typed edits.
        setChecked(null);
        return;
      }
      const request = new AbortController();
      validation = request;
      setChecked(null);
      void checkDraftSession(draft.binding, request.signal)
        .catch(() => false)
        .then((match) => {
          if (request.signal.aborted || document.hidden) return;
          if (match) setChecked(draft.id);
          else {
            takeDraft(null);
            onLost();
          }
        });
    };
    const leave = () => {
      validation?.abort();
      // A page kept alive by the browser's back/forward cache must not retain the draft.
      flushSync(() => takeDraft(null));
    };
    document.addEventListener("visibilitychange", visibility);
    addEventListener("pagehide", leave);
    addEventListener("focus", visibility);
    return () => {
      validation?.abort();
      document.removeEventListener("visibilitychange", visibility);
      removeEventListener("pagehide", leave);
      removeEventListener("focus", visibility);
    };
  }, [draft, onLost, takeDraft]);

  return { draft, draftChecked: draft !== null && checked === draft.id && !document.hidden, takeDraft };
}
