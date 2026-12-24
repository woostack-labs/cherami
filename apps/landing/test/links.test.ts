// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import assert from "node:assert/strict";
import { it } from "node:test";
import { brokenLinks } from "../scripts/links.ts";

it("finds links to missing pages, files and anchors, and nothing else", () => {
  const site: Record<string, string> = {
    "index.html": `<a href="/docs/">ok</a><a href="/docs/#setup">ok</a><a href="/logo.svg">ok</a><a href="#sample">ok</a><a href="https://example.com/x">ok</a>`,
    "docs/index.html": `<h2 id="setup">Setup</h2><a href="#setup">ok</a><a href="#gone">no</a><a href="/docs/gone/">no</a><a href="/docs/#nope">no</a>`,
    "logo.svg": "",
  };
  const broken = brokenLinks(Object.keys(site), (file) => site[file]!, ["/docs/#setup", "/moved/"]);
  assert.deepEqual(broken, [
    "docs/index.html: #gone",
    "docs/index.html: /docs/gone/",
    "docs/index.html: /docs/#nope",
    "moved to: /moved/",
  ]);
});
