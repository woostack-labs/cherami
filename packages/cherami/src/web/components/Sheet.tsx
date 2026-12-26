// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { Dialog } from "@base-ui/react/dialog";
import type { ReactNode, RefObject } from "react";
import { useConfig } from "../config-context";
import { HeadingText } from "./HeadingText";
import { Close } from "./icons";

/** A dialog on wide screens and a bottom sheet on phones (the layout is CSS). */
export function Sheet(props: {
  open: boolean;
  title: string;
  onClose: () => void;
  initialFocus?: RefObject<HTMLElement | null>;
  compact?: boolean;
  titleRef?: RefObject<HTMLHeadingElement | null>;
  closeLabel?: string;
  closeDisabled?: boolean;
  keepOnOutsidePress?: boolean;
  /** Where focus goes on close; false leaves it (for example on a new post). */
  finalFocus?: () => HTMLElement | null | false;
  children: ReactNode;
}) {
  const { labels } = useConfig();
  return (
    <Dialog.Root
      open={props.open}
      disablePointerDismissal={props.keepOnOutsidePress ?? false}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop data-ca="sheet-backdrop" />
        <Dialog.Popup
          data-ca="sheet"
          data-app-details={props.compact || undefined}
          {...(props.initialFocus ? { initialFocus: props.initialFocus } : {})}
          {...(props.finalFocus ? { finalFocus: () => props.finalFocus?.() ?? true } : {})}
        >
          <div className="ca-sheet-head">
            <Dialog.Title {...(props.titleRef ? { ref: props.titleRef, tabIndex: -1 } : {})}>
              <HeadingText>{props.title}</HeadingText>
            </Dialog.Title>
            {props.closeLabel ? (
              <Dialog.Close className="ca-button" data-kind="quiet" disabled={props.closeDisabled ?? false}>
                {props.closeLabel}
              </Dialog.Close>
            ) : (
              <Dialog.Close
                className="ca-icon-button"
                aria-label={labels.cancel}
                disabled={props.closeDisabled ?? false}
              >
                <Close />
              </Dialog.Close>
            )}
          </div>
          <div className="ca-sheet-body">{props.children}</div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
