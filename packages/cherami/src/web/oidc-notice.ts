// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { OIDC_NOTICE_PARAM } from "../config/oidc";

export type OidcNotice = "again" | "unavailable" | "denied" | "canceled" | null;

export function takeOidcNotice(): OidcNotice {
  const url = new URL(location.href);
  const reason = url.searchParams.get(OIDC_NOTICE_PARAM);
  // A legacy app's fragment credential has no meaning here, including on hash navigation.
  if (reason !== null || url.hash) {
    url.searchParams.delete(OIDC_NOTICE_PARAM);
    history.replaceState(history.state, "", `${url.pathname}${url.search}`);
  }
  return reason === "denied" || reason === "canceled" || reason === "again" || reason === "unavailable" ? reason : null;
}
