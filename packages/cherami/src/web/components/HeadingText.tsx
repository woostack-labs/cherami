// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).

/** The text of a page or sheet heading, inside its `h1` or `h2`, sized to fit by styles/fit.css. */
export function HeadingText({ children }: { children: string }) {
  return (
    <>
      <span className="ca-heading-copy" data-text={children} />
      <span className="ca-heading">
        <span>{children}</span>
      </span>
    </>
  );
}
