// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { AppDetail } from "../../host/app-details";
import { ApiError, fetchPrivateAppDetails } from "../api";
import { useAuth } from "../auth";
import { useConfig } from "../config-context";
import { AppDetailFields } from "./AppDetailFields";
import { Sheet } from "./Sheet";

type Result = { kind: "loading" | "error" } | { kind: "ready"; fields: AppDetail[] };

export function PrivateAppDetails({
  id,
  open,
  close,
  returnFocus,
}: {
  id: number;
  open: boolean;
  close: () => void;
  returnFocus: () => HTMLElement | null;
}) {
  const { labels } = useConfig();
  const auth = useAuth();
  const title = useRef<HTMLHeadingElement>(null);
  const controller = useRef<AbortController | null>(null);
  const [result, setResult] = useState<Result>({ kind: "loading" });
  const callbacks = useRef({ close, sessionEnded: auth.sessionEnded, adminRefused: auth.adminRefused });
  useEffect(() => {
    callbacks.current = { close, sessionEnded: auth.sessionEnded, adminRefused: auth.adminRefused };
  });
  const dismiss = () => {
    controller.current?.abort();
    setResult({ kind: "loading" });
    close();
  };

  useEffect(() => {
    if (!open) return;
    const request = new AbortController();
    controller.current = request;
    const leave = () => {
      request.abort();
      flushSync(() => {
        setResult({ kind: "loading" });
        callbacks.current.close();
      });
    };
    const visibility = () => {
      if (document.hidden) leave();
    };
    addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", visibility);
    if (document.hidden) callbacks.current.close();
    else
      void fetchPrivateAppDetails(id, request.signal).then(
        (fields) => {
          if (!request.signal.aborted && !document.hidden) setResult({ kind: "ready", fields });
        },
        (error: unknown) => {
          if (request.signal.aborted) return;
          if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
            setResult({ kind: "loading" });
            callbacks.current.close();
            if (error.status === 401) callbacks.current.sessionEnded();
            else callbacks.current.adminRefused();
          } else setResult({ kind: "error" });
        },
      );
    return () => {
      request.abort();
      removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [id, open]);

  return (
    <Sheet
      open={open}
      compact
      title={labels.privateAppDetailsTitle}
      closeLabel={labels.closeAppDetails}
      onClose={dismiss}
      titleRef={title}
      initialFocus={title}
      finalFocus={returnFocus}
    >
      {/* An explicit tab stop lets keyboard users scroll this region in all supported browsers. */}
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <section className="ca-draft-review ca-draft-scroll" aria-label={labels.sharedAppDetails} tabIndex={0}>
        {open && result.kind === "ready" ? (
          result.fields.length ? (
            <AppDetailFields fields={result.fields} />
          ) : (
            <p>{labels.privateAppDetailsEmpty}</p>
          )
        ) : result.kind === "error" ? (
          <output>{labels.privateAppDetailsError}</output>
        ) : (
          <output>{labels.loading}</output>
        )}
      </section>
    </Sheet>
  );
}
