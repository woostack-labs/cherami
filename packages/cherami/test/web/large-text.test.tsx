// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { publicConfig, resolveConfig } from "../../src/config/resolve";
import { App } from "../../src/web/App";

// What fits can't be measured in happy-dom, so the rendered page is laid out by headless Chrome, each
// case in a 320px wide frame. Skipped where there's no Chrome, except on CI.
const chrome = [
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((path) => path && existsSync(path));

const CASES = {
  normal: { name: "Tern", logo: true, text: "100%" },
  short: { name: "Tern", logo: true, text: "200%" },
  long: { name: "Marigold Harbour Field Notebook", logo: true, text: "200%" },
  longWithoutLogo: { name: "Marigold Harbour Field Notebook", logo: false, text: "200%" },
  largest: { name: "Tern", logo: true, text: "320%" },
};
type Case = keyof typeof CASES;
interface Measured {
  nameShown: boolean;
  placeholderShown: boolean;
  circle: number;
  initials: number;
  accountEnd: number;
}

const css = ["theme/contract.css", "web/styles/board.css", "web/styles/sign-in.css"]
  .map((file) => readFileSync(join(import.meta.dirname, "../../src", file), "utf8"))
  .join("\n");

/** The page with the New post sheet open, as HTML. */
async function page({ name, logo, text }: (typeof CASES)[Case]) {
  const config = resolveConfig({
    origin: "https://feedback.example.test",
    name,
    backLink: { label: "Back to Tern", href: "https://example.test/" },
    host: { signInUrl: "https://example.test/sign-in?return_to={returnTo}" },
  });
  const src = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>";
  render(<App config={{ ...publicConfig(config), logo: logo ? { src, srcDark: null, alt: "" } : null }} />);
  await screen.findByText("Account: Maya R.");
  await userEvent.click(screen.getAllByRole("button", { name: "New post" })[0]!);
  await screen.findByLabelText("Title");
  const html = `<!doctype html><html style="font-size: ${text}"><style>${css}</style>${document.body.innerHTML}</html>`;
  cleanup();
  return html;
}

/** Runs in Chrome: measures every frame and leaves the results in the page. */
function measure() {
  const results: Record<string, unknown> = {};
  for (const frame of document.querySelectorAll("iframe")) {
    const find = (selector: string) => frame.contentDocument!.querySelector(selector)!;
    const shown = (element: Element, pseudo?: string) =>
      frame.contentWindow!.getComputedStyle(element, pseudo).webkitTextFillColor !== "rgba(0, 0, 0, 0)";
    const initials = frame.contentDocument!.createRange();
    initials.selectNodeContents(find(".ca-avatar"));
    results[frame.id] = {
      nameShown: shown(find('[data-ca="brand-name"]')),
      placeholderShown: shown(find("#ca-post-title"), "::placeholder"),
      circle: find(".ca-avatar").getBoundingClientRect().width,
      initials: initials.getBoundingClientRect().width,
      accountEnd: find('[data-ca="account"]').getBoundingClientRect().right,
    };
  }
  document.body.textContent = `RESULTS${JSON.stringify(results)}RESULTS`;
}

it.skipIf(!chrome && !process.env.CI)(
  "fits the header and the title field at 320px with large text",
  async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      Response.json(
        url.startsWith("/api/session")
          ? { viewer: { displayName: "Maya R.", admin: false } }
          : {
              posts: [],
              nextCursor: null,
              counts: { all: 0, open: 0, planned: 0, in_progress: 0, done: 0, declined: 0 },
            },
      ),
    );
    let frames = "";
    for (const [id, options] of Object.entries(CASES)) {
      const srcdoc = (await page(options)).replaceAll("&", "&amp;").replaceAll('"', "&quot;");
      frames += `<iframe id="${id}" width="320" height="640" srcdoc="${srcdoc}"></iframe>`;
    }
    const dir = mkdtempSync(join(tmpdir(), "cherami-large-text-"));
    try {
      const file = join(dir, "page.html");
      writeFileSync(file, `<!doctype html><body>${frames}<script>onload = () => setTimeout(${measure}, 500)</script>`);
      const flags = ["--headless=new", "--no-sandbox", "--disable-gpu", `--user-data-dir=${join(dir, "profile")}`];
      const dom = execFileSync(chrome!, [...flags, "--virtual-time-budget=5000", "--dump-dom", `file://${file}`], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 60_000,
      });
      const measured = JSON.parse(dom.split("RESULTS")[1]!) as Record<Case, Measured>;

      expect(measured.normal).toMatchObject({ nameShown: true, placeholderShown: true, circle: 24 });
      expect(measured.short.nameShown).toBe(true);
      expect(measured.long.nameShown).toBe(false);
      expect(measured.longWithoutLogo.nameShown).toBe(true);
      expect(measured.largest.placeholderShown).toBe(false);
      for (const { circle, initials, accountEnd } of Object.values(measured)) {
        expect(initials).toBeLessThan(circle);
        expect(accountEnd).toBeLessThanOrEqual(320);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
  90_000,
);
