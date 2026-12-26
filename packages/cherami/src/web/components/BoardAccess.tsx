// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { useEffect, useRef, type ReactNode } from "react";
import { useAuth } from "../auth";
import { useConfig } from "../config-context";
import type { OidcNotice } from "../oidc-notice";
import { HeadingText } from "./HeadingText";

export function BoardAccess({ children, notice }: { children: ReactNode; notice?: OidcNotice | undefined }) {
  const { signIn, name, label, labels } = useConfig();
  const auth = useAuth();
  const heading = useRef<HTMLHeadingElement>(null);
  const ended = auth.notice === "ended";
  useEffect(() => {
    if (notice || ended) heading.current?.focus();
  }, [notice, ended]);
  if (signIn?.method !== "oidc" || auth.viewer) return children;
  const messages = {
    denied: [
      "This account doesn’t have access",
      "You signed in, but this account isn’t allowed to open this board.",
      "Try an account that has access, or ask the board owner for help.",
    ],
    canceled: [
      "Sign-in canceled",
      "No account was signed in to the board.",
      "Try signing in again when you’re ready. You don’t need to register another client or change any settings.",
    ],
    again: [labels.signInAgainTitle, labels.signInAgainBody],
    unavailable: [labels.signInUnavailableTitle, "The board couldn’t finish sign-in. Try again in a moment."],
  };
  const [title, lead, hint] = notice
    ? messages[notice]
    : [[name, label].filter(Boolean).join(" "), "Sign in to open this board."];
  return (
    <section className="ca-page" data-ca="board-access" aria-labelledby="board-access-heading">
      <h1 id="board-access-heading" data-ca="board-title" tabIndex={-1} ref={heading}>
        <HeadingText>{title!}</HeadingText>
      </h1>
      <p data-ca="board-intro">{lead}</p>
      {hint ? <p data-ca="board-intro">{hint}</p> : null}
      <button
        type="button"
        className="ca-button"
        data-kind="primary"
        data-ca="sign-in-button"
        onClick={() => auth.startSignIn()}
      >
        {notice ? "Try sign-in again" : labels.signIn}
      </button>
    </section>
  );
}
