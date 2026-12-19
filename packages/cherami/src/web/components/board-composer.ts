// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { useEffect, useRef, useState } from "react";
import { useAuth } from "../auth";

export function useBoardComposer() {
  const auth = useAuth();
  const [composing, setComposing] = useState(false);
  const newPostButton = useRef<HTMLButtonElement>(null);
  // The New post button that opened the sheet (the header's, or the no-results state's).
  const composerOpener = useRef<HTMLButtonElement | null>(null);
  const justPosted = useRef(false);
  const hadDraft = useRef(false);
  if (auth.draft && composing) setComposing(false);
  useEffect(() => {
    if (auth.draft) {
      justPosted.current = false;
      hadDraft.current = true;
    } else if (hadDraft.current) {
      hadDraft.current = false;
      if (justPosted.current) return;
      const frame = requestAnimationFrame(() => newPostButton.current?.focus({ preventScroll: true }));
      return () => cancelAnimationFrame(frame);
    }
  }, [auth.draft]);
  const close = () => {
    setComposing(false);
    if (auth.draft) {
      auth.abandonDraft();
      auth.dismissLaunchBanner();
    }
  };
  const openComposer = (event: { currentTarget: HTMLButtonElement }) => {
    composerOpener.current = event.currentTarget;
    justPosted.current = false;
    if (auth.viewer) setComposing(true);
    else auth.promptSignIn("post");
  };

  return {
    newPostButton,
    openComposer,
    posted: () => {
      justPosted.current = true;
      close();
    },
    draft: auth.draft,
    draftVerification: auth.draftVerification,
    open: composing || auth.draft !== null,
    close,
    returnFocus: () =>
      justPosted.current
        ? false
        : !auth.draft && composerOpener.current?.isConnected
          ? composerOpener.current
          : newPostButton.current,
  };
}
