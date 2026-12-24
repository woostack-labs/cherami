// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { Fragment, type CSSProperties } from "react";

/** One message in a Flow: from and to are places in `parties`; the same place twice is work done there. */
type FlowStep = [from: number, to: number, text: string];

/** Who talks to whom, in order. The steps are a real list, so they read the same without the arrows. */
export function Flow({ title, parties, steps }: { title: string; parties: string[]; steps: FlowStep[] }) {
  return (
    <figure className="d-diagram not-prose" style={{ "--parties": parties.length } as CSSProperties}>
      <figcaption>{title}</figcaption>
      <div className="d-parties" aria-hidden="true">
        {parties.map((party) => (
          <span key={party}>{party}</span>
        ))}
      </div>
      <ol className="d-steps">
        {steps.map(([from, to, text]) => (
          <li
            key={text}
            data-way={to > from ? "right" : to < from ? "left" : "self"}
            style={{ "--at": Math.min(from, to), "--span": Math.abs(to - from) } as CSSProperties}
          >
            <span className="d-step">
              <span className="sr-only">{from === to ? parties[from] : `${parties[from]} to ${parties[to]}`}: </span>
              {text}
            </span>
            <span className="d-arrow" aria-hidden="true" />
          </li>
        ))}
      </ol>
    </figure>
  );
}

type Part = string | [name: string, detail: string];

/** Lets a narrow box break a hostname after a dot, not inside a word. */
const breakable = (text: string) =>
  text.split(/(?<=\.)/).map((piece, index) => (
    <Fragment key={piece}>
      {index ? <wbr /> : null}
      {piece}
    </Fragment>
  ));

/** What sits on what: rows of parts, each row using the one below it. */
export function Layers({ title, rows }: { title: string; rows: Part[][] }) {
  return (
    <figure className="d-diagram not-prose">
      <figcaption>{title}</figcaption>
      <ol className="d-layers">
        {rows.map((parts) => (
          <li key={parts.flat().join()}>
            {parts.map((part) => {
              const [name, detail] = typeof part === "string" ? [part] : part;
              return (
                <span className="d-part" key={name}>
                  <b>{breakable(name)}</b> {detail ? <small>{breakable(detail)}</small> : null}
                </span>
              );
            })}
          </li>
        ))}
      </ol>
    </figure>
  );
}
