// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { useEffect, useId, useLayoutEffect, useRef, useState, type ClipboardEvent, type FormEvent } from "react";
import { ApiError, createDraftPost, createPost, moderate, type PostDetail } from "../api";
import type { ActiveDraft } from "../draft-session";
import { useAuth } from "../auth";
import { useConfig } from "../config-context";
import { charCount, fill, waitText } from "../format";
import { useUnsent } from "../unsent";
import { AppDetailFields } from "./AppDetailFields";
import { ImageField, imageFiles, useImageUploads } from "./ImageField";
import { Sheet } from "./Sheet";

// Matches the server's limits (src/worker/posts.ts) and the D1 checks.
const LIMITS = { title: 120, details: 5000 } as const;
// The counter appears this close to the limit.
const NEAR = { title: 20, details: 500 } as const;

type Field = keyof typeof LIMITS;
type Errors = Partial<Record<Field, string>>;

/**
 * The New post sheet: title, optional details and, when the board has image uploads on, up to 4
 * images. A new post goes live at once. With `editing` it is the admin's Edit post sheet for that
 * post, saved with `PATCH /api/posts/:id`; images can't be changed there.
 */
export function PostSheet(props: {
  open: boolean;
  onClose: () => void;
  onPosted: (post: PostDetail) => void;
  returnFocus: () => HTMLElement | null | false;
  editing?: Pick<PostDetail, "id" | "title" | "details" | "author"> | null;
  draft?: ActiveDraft | null;
  draftVerification?: AbortSignal | null;
}) {
  const { labels, images, newPostNote } = useConfig();
  const auth = useAuth();
  const editing = props.editing ?? null;
  // The host's note is for new posts only, not an admin's edit.
  const note = editing ? undefined : newPostNote;
  const uploads = useImageUploads();
  const disposeImages = uploads.dispose;
  const withImages = images && !editing;
  const draft = props.draft;
  const compact = Boolean(draft?.fields.length);
  const verification = props.draftVerification;
  const verified = !draft || verification?.aborted === false;
  const [fields, setFields] = useState(() => draft?.fields ?? []);
  const [include, setInclude] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const consentHelp = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const composerScroll = useRef<HTMLDivElement>(null);
  const reviewScroll = useRef<HTMLDivElement>(null);
  const savedScroll = useRef(0);
  const nextFocus = useRef<"heading" | "composer" | number | null>(null);
  // Post was pressed while images were still uploading: it posts once they finish.
  const [waiting, setWaiting] = useState(false);
  // Each Post press, so closing the sheet while it waits for uploads drops that post.
  const pending = useRef(0);
  useLayoutEffect(
    () => () => {
      pending.current += 1;
      // The board keys this sheet to the app draft. The inspector is only another view of it.
      if (draft) disposeImages();
    },
    [draft, disposeImages],
  );
  const close = () => {
    if (draft && busy) return;
    if (inspecting) {
      backToDraft();
      return;
    }
    pending.current += 1;
    setWaiting(false);
    props.onClose();
  };
  const [values, setValues] = useUnsent(editing ? null : "post", auth.viewer?.id, { title: "", details: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState("");
  // Counts each message shown, so the same message again still takes focus.
  const [shown, setShown] = useState(0);
  const say = (text: string) => {
    setMessage(text);
    setShown((n) => n + 1);
  };
  const [busy, setBusy] = useState(false);
  // Opening the Edit sheet starts from the post as it is now.
  const [openedFor, setOpenedFor] = useState<number | null>(null);
  const openKey = props.open && editing ? editing.id : null;
  if (openKey !== openedFor) {
    setOpenedFor(openKey);
    if (editing && openKey !== null) {
      setValues({ title: editing.title, details: editing.details });
      setErrors({});
      setMessage("");
    }
  }
  const titleRef = useRef<HTMLInputElement>(null);
  const detailsRef = useRef<HTMLTextAreaElement>(null);
  const messageRef = useRef<HTMLParagraphElement>(null);
  const backToDraft = () => {
    nextFocus.current = "composer";
    setInspecting(false);
  };
  const removeDetails = (index?: number) => {
    const rest = index === undefined ? [] : fields.filter((_, i) => i !== index);
    setFields(rest);
    if (rest.length) nextFocus.current = Math.min(index!, rest.length - 1);
    else {
      setInclude(false);
      backToDraft();
    }
    setAnnouncement(
      index === undefined ? labels.allDetailsRemoved : fill(labels.detailRemoved, { label: fields[index]!.label }),
    );
  };

  useLayoutEffect(() => {
    if (!verified || nextFocus.current === null) return;
    const where = nextFocus.current;
    nextFocus.current = null;
    if (where === "heading") heading.current?.focus({ preventScroll: true });
    else if (where === "composer") {
      if (composerScroll.current) composerScroll.current.scrollTop = savedScroll.current;
      if (reviewButton.current) reviewButton.current.focus({ preventScroll: true });
      else detailsRef.current?.focus();
    } else {
      reviewScroll.current?.querySelectorAll<HTMLButtonElement>("li button")[where]?.focus();
    }
  }, [fields, inspecting, verified]);
  useLayoutEffect(() => {
    if (!compact || inspecting || !props.open || CSS.supports("field-sizing", "content")) return;
    const textarea = detailsRef.current;
    if (!textarea) return;
    const fit = () => {
      textarea.style.height = "auto";
      const border = textarea.offsetHeight - textarea.clientHeight;
      textarea.style.height = `${textarea.scrollHeight + border}px`;
    };
    fit();
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, [compact, inspecting, props.open, values.details]);

  // A message that the post or the edit wasn't saved takes focus, so it is read out.
  useEffect(() => {
    if (shown) messageRef.current?.focus();
  }, [shown]);

  const validate = (): Errors => {
    const found: Errors = {};
    const title = values.title.replace(/\s+/g, " ").trim();
    const details = values.details.trim();
    if (!title) found.title = labels.titleRequired;
    else if (charCount(title) > LIMITS.title) {
      found.title = fill(labels.titleTooLong, { max: LIMITS.title, n: charCount(title) });
    }
    if (charCount(details) > LIMITS.details) {
      found.details = fill(labels.detailsTooLong, {
        max: LIMITS.details.toLocaleString(),
        n: charCount(details).toLocaleString(),
      });
    }
    return found;
  };

  const focusFirstError = (found: Errors) => {
    if (found.title) titleRef.current?.focus();
    else if (found.details) detailsRef.current?.focus();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || waiting || !verified || inspecting) return;
    if (
      draft &&
      (document.hidden ||
        verification?.aborted ||
        (event.nativeEvent as SubmitEvent).submitter !== submitButton.current)
    )
      return;
    const found = validate();
    setErrors(found);
    setMessage("");
    if (found.title || found.details) {
      focusFirstError(found);
      return;
    }
    // Post waits for images still uploading, and is refused while one has failed.
    const press = ++pending.current;
    let imageIds: string[] = [];
    if (withImages) {
      if (uploads.uploading) setWaiting(true);
      const ids = await uploads.settled();
      // The sheet was closed while it waited: nothing is posted, and the draft stays.
      if (press !== pending.current) return;
      setWaiting(false);
      // A successful new check does not revive a Post pressed before the lock.
      if (draft && (document.hidden || verification?.aborted)) return;
      if (!ids) return say(labels.imagesNotUploaded);
      imageIds = ids;
    }
    setBusy(true);
    try {
      const input = { ...values, ...(imageIds.length ? { images: imageIds } : {}) };
      const post = editing
        ? await moderate(editing.id, values)
        : draft
          ? await createDraftPost(input, draft.binding, include ? fields : null)
          : await createPost(input);
      if (draft && press !== pending.current) return;
      setValues({ title: "", details: "" });
      uploads.reset();
      if (!editing) auth.notePostOrVote();
      props.onPosted(post);
    } catch (error) {
      if (draft && press !== pending.current) return;
      if (draft && error instanceof ApiError && error.body.error === "draft_session_changed") {
        props.onClose();
        auth.toast(labels.appDraftEnded);
      } else if (error instanceof ApiError && error.status === 401) {
        props.onClose();
        auth.sessionEnded();
      } else if (editing && error instanceof ApiError && error.status === 403) {
        props.onClose();
        auth.adminRefused();
      } else if (error instanceof ApiError && error.status === 429) {
        say(fill(labels.postRateLimited, { wait: waitText(error.body.retryAfter ?? 60) }));
      } else if (error instanceof ApiError && error.body.fields?.some((f) => f.field === "images")) {
        // The uploads expired or were refused: each must upload again.
        uploads.expire();
        say(labels.imagesNotUploaded);
      } else if (draft) {
        const uncertain =
          !(error instanceof ApiError) ||
          error.body.error === "post_outcome_unknown" ||
          (error.status >= 500 && error.body.error !== "app_details_unavailable");
        say(uncertain ? labels.appDraftPostUnknown : labels.appDetailsPostFailed);
      } else {
        // A failed save keeps every edit.
        say(editing ? labels.saveFailed : labels.postFailed);
      }
    } finally {
      setBusy(false);
    }
  };

  const field = (name: Field) => {
    const value = values[name];
    const length = charCount(value);
    const error = errors[name];
    const showCount = error !== undefined || length >= LIMITS[name] - NEAR[name];
    const id = `ca-${editing ? "edit" : "post"}-${name}`;
    const shared = {
      id,
      name,
      value,
      placeholder: name === "title" ? labels.titlePlaceholder : labels.detailsPlaceholder,
      "aria-invalid": error ? true : undefined,
      "aria-describedby": error ? `${id}-error` : undefined,
      onChange: (event: { target: { value: string } }) => {
        setValues((v) => ({ ...v, [name]: event.target.value }));
        // An error clears once the field is edited; the next Post checks again.
        if (error) setErrors((e) => ({ ...e, [name]: undefined }));
      },
    };
    return (
      <div className="ca-field">
        <label htmlFor={id}>
          {name === "title" ? (
            labels.titleLabel
          ) : (
            <>
              {labels.detailsLabel} <span>({labels.optional})</span>
            </>
          )}
        </label>
        {name === "title" ? (
          <div className="ca-placeholder-field">
            <input
              {...shared}
              ref={titleRef}
              autoComplete="off"
              enterKeyHint="next"
              onKeyDown={
                draft
                  ? (event) => {
                      if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        detailsRef.current?.focus();
                      }
                    }
                  : undefined
              }
            />
            <span className="ca-placeholder-fit" aria-hidden="true">
              {shared.placeholder}
            </span>
          </div>
        ) : (
          <textarea {...shared} ref={detailsRef} rows={compact ? 2 : 4} />
        )}
        {error || showCount ? (
          <div className="ca-field-foot">
            {error ? (
              <span className="ca-field-error" id={`${id}-error`}>
                {error}
              </span>
            ) : null}
            {showCount ? (
              <span className="ca-counter" data-over={length > LIMITS[name] || undefined}>
                {length.toLocaleString()} / {LIMITS[name].toLocaleString()}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };

  const content = (
    <>
      {message ? (
        <p className="ca-form-message" role="alert" tabIndex={-1} ref={messageRef}>
          {message}
        </p>
      ) : null}
      {note ? (
        <p data-ca="post-note">
          {note.text}
          {note.link ? (
            <>
              {" "}
              <a href={note.link.href} target="_blank" rel="noopener noreferrer">
                {note.link.label}
              </a>
            </>
          ) : null}
        </p>
      ) : null}
      {field("title")}
      {field("details")}
      {withImages ? <ImageField uploads={uploads} onChange={() => setMessage("")} compact={compact} /> : null}
      {draft?.unavailable ? <output className="ca-draft-helper">{labels.appDetailsExpired}</output> : null}
      {verified && fields.length ? (
        <div className="ca-draft-consent">
          <label>
            <input
              type="checkbox"
              checked={include}
              onChange={(event) => setInclude(event.target.checked)}
              disabled={waiting || busy}
              aria-describedby={consentHelp}
            />
            {labels.includeAppDetails}
          </label>
          <div className="ca-draft-consent-info">
            <p id={consentHelp}>{labels.appDetailsPrivacy}</p>
            <button
              type="button"
              className="ca-button"
              data-kind="quiet"
              ref={reviewButton}
              disabled={waiting || busy}
              onClick={() => {
                savedScroll.current = composerScroll.current?.scrollTop ?? 0;
                nextFocus.current = "heading";
                setInspecting(true);
              }}
            >
              {labels.seeAppDetails}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
  const buttons = (
    <>
      <button type="button" className="ca-button" data-kind="quiet" onClick={close} disabled={Boolean(draft && busy)}>
        {labels.cancel}
      </button>
      <button
        type="submit"
        className="ca-button"
        data-kind="primary"
        ref={submitButton}
        disabled={busy || !verified}
        aria-disabled={waiting || undefined}
      >
        {editing
          ? busy
            ? labels.saving
            : labels.save
          : waiting
            ? labels.imagesStillUploading
            : busy
              ? labels.posting
              : labels.post}
      </button>
    </>
  );

  return (
    <Sheet
      open={props.open}
      title={inspecting ? labels.appDetailsTitle : editing ? labels.editPost : labels.newPostTitle}
      onClose={close}
      initialFocus={titleRef}
      finalFocus={props.returnFocus}
      compact={compact}
      {...(compact ? { titleRef: heading } : {})}
      {...(inspecting ? { closeLabel: labels.backToDraft } : {})}
      closeDisabled={Boolean(draft && busy)}
      keepOnOutsidePress={inspecting || Boolean(draft && busy)}
    >
      <form
        data-ca="post-form"
        noValidate
        hidden={inspecting}
        {...(compact ? { autoComplete: "off" } : {})}
        onSubmit={(event) => void submit(event)}
        onPaste={(event: ClipboardEvent) => {
          // Pasted images join the Images field; pasted text stays text.
          const files = imageFiles(event.clipboardData.files);
          if (!withImages || !files.length) return;
          event.preventDefault();
          uploads.add(files);
          setMessage("");
        }}
      >
        {compact ? (
          <div className="ca-draft-content ca-draft-scroll" ref={composerScroll}>
            {content}
          </div>
        ) : (
          content
        )}
        <div className="ca-form-actions">
          {editing ? (
            <span className="ca-posting-as">{fill(labels.editNote, { author: editing.author.displayName })}</span>
          ) : auth.viewer ? (
            <span className="ca-posting-as">{fill(labels.postingAs, { name: auth.viewer.displayName })}</span>
          ) : null}
          {compact ? <div className="ca-draft-action-buttons">{buttons}</div> : buttons}
        </div>
      </form>
      {inspecting ? (
        <>
          <div className="ca-draft-review ca-draft-scroll" ref={reviewScroll}>
            {verified ? (
              <>
                <p>{labels.appDetailsReview}</p>
                <AppDetailFields fields={fields} onRemove={removeDetails} />
              </>
            ) : (
              <output>{labels.appDetailsCheck}</output>
            )}
          </div>
          {verified ? (
            <div className="ca-draft-review-actions">
              <button type="button" className="ca-button" data-kind="quiet" onClick={() => removeDetails()}>
                {labels.removeAllDetails}
              </button>
            </div>
          ) : null}
        </>
      ) : null}
      {compact ? (
        <output className="ca-visually-hidden" aria-atomic="true">
          {announcement}
        </output>
      ) : null}
    </Sheet>
  );
}
