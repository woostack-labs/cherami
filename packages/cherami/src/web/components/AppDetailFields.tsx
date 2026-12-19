// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import type { AppDetail } from "../../host/app-details";
import { useConfig } from "../config-context";
import { fill } from "../format";

export function AppDetailFields({ fields, onRemove }: { fields: AppDetail[]; onRemove?: (index: number) => void }) {
  const { labels } = useConfig();
  return (
    // oxlint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics when list-style is none.
    <ul className="ca-app-detail-list" role="list">
      {fields.map(({ label, value }, index) => (
        <li className="ca-app-detail-row" key={label}>
          <dl className="ca-app-detail-pair">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </dl>
          {onRemove ? (
            <button
              type="button"
              className="ca-button"
              data-kind="quiet"
              aria-label={fill(labels.removeDetailFor, { label })}
              onClick={() => onRemove(index)}
            >
              {labels.removeDetail}
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
