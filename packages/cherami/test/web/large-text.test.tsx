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
// case in a frame of its own, 320px wide unless it says otherwise. Skipped where there's no Chrome, except on CI.
const chrome = [
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((path) => path && existsSync(path));

interface Options {
  name: string;
  logo: boolean;
  text: string;
  width?: number;
  backLink?: string;
  /** CSS a host adds. */
  style?: string;
  /** Every heading on the page. */
  heading?: string;
  path?: string;
}
const tern = { name: "Tern", logo: true };
const longName = { name: "Marigold Harbour Field Notebook Club", logo: true };
const longWord = "Notifications";
const tooLong = "Lighthousekeepersnotebookarchivesynchronisation";
const CASES = {
  normal: { name: "Tern", logo: true, text: "100%" },
  short: { name: "Tern", logo: true, text: "200%" },
  long: { ...longName, text: "200%" },
  longWithoutLogo: { ...longName, logo: false, text: "200%" },
  longNormal: { ...longName, text: "100%" },
  longWide: { ...longName, text: "100%", width: 1280, backLink: `Back to ${longName.name}` },
  longBackLink: { ...longName, text: "100%", width: 390, backLink: `Back to ${longName.name}` },
  longBackLinkWithoutLogo: {
    ...longName,
    logo: false,
    text: "100%",
    width: 390,
    backLink: `Back to ${longName.name}`,
  },
  ownStyle: {
    ...tern,
    text: "100%",
    width: 1280,
    style:
      ':is([data-ca="brand-name"], [data-ca="brand-label"]) { font-size: 24px; line-height: 1; padding-block: 4px; }',
  },
  largest: { name: "Harbour", logo: true, text: "320%" },
  severalWords: { ...tern, text: "200%", heading: "Ideas for the harbour log" },
  longWord: { ...tern, text: "200%", heading: `${longWord} log` },
  tooLong: { ...tern, text: "200%", heading: tooLong },
  tooLongLargest: { ...tern, text: "320%", heading: tooLong },
  longWordPost: { ...tern, text: "200%", heading: longWord, path: "/posts/1" },
  longWordMissing: { ...tern, text: "200%", heading: longWord, path: "/nowhere" },
} satisfies Record<string, Options>;
type Case = keyof typeof CASES;
interface Measured {
  name: "whole" | "cut" | "hidden";
  nameWidth: number;
  labelShown: boolean;
  /** Whether the line of the name and of the label is as high as its box allows, so no letter is cut. */
  linesFit: boolean;
  placeholderShown: boolean;
  searchShown: boolean;
  circle: number;
  initials: number;
  /** From the end of the account to the end of the page's content. */
  accountRoom: number;
  /** The page's heading, then the sheet's: its text size, where its text and its line end, and whether a word is broken. */
  headings: { size: number; end: number; lineEnd: number; broken: boolean }[];
}

const css = ["theme/contract.css", "web/styles/board.css", "web/styles/sign-in.css", "web/styles/fit.css"]
  .map((file) => readFileSync(join(import.meta.dirname, "../../src", file), "utf8"))
  .join("\n")
  // Letters equally wide on every machine, so that the long word is too wide for the line only at full size.
  .concat(":root { --ca-font-heading: monospace, monospace; }");

const POST = {
  id: 1,
  title: longWord,
  excerpt: "",
  details: "",
  status: "open",
  voteCount: 3,
  author: { displayName: "Maya R." },
  createdAt: "2026-10-02T00:00:00Z",
  updatedAt: "2026-10-02T00:00:00Z",
};

/** The page as HTML, with the New post sheet open when it's the board. */
async function page({ name, logo, text, heading, backLink = "Back to Tern", style = "", path = "/" }: Options) {
  history.replaceState(null, "", path);
  const config = resolveConfig({
    origin: "https://feedback.example.test",
    name,
    label: "Feedback",
    backLink: { label: backLink, href: "https://example.test/" },
    host: { signInUrl: "https://example.test/sign-in?return_to={returnTo}" },
    ...(heading ? { labels: { boardTitle: heading, newPostTitle: heading, notFoundTitle: heading } } : {}),
  });
  const src = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>";
  render(<App config={{ ...publicConfig(config), logo: logo ? { src, srcDark: null, alt: "" } : null }} />);
  await screen.findByText("Account: Maya R.");
  if (path === "/") {
    await userEvent.click(screen.getAllByRole("button", { name: "New post" })[0]!);
    await screen.findByLabelText("Title");
  }
  // A screen reader reads each heading once and whole.
  const level1 = await screen.findByRole("heading", { level: 1, hidden: true });
  expect(level1.textContent).toBe(heading ?? "Feedback");
  expect(document.querySelector('[data-ca="post"]') !== null).toBe(path === "/posts/1");
  const html = `<!doctype html><html style="font-size: ${text}"><style>${css}</style><style>${style}</style>${document.body.innerHTML}</html>`;
  cleanup();
  return html;
}

/** Runs in Chrome: measures every frame and leaves the results in the page. */
function measure() {
  const results: Record<string, unknown> = {};
  for (const frame of document.querySelectorAll("iframe")) {
    const find = (selector: string) => frame.contentDocument!.querySelector(selector)!;
    // The content is 720px wide at most, with 16px beside it.
    const width = frame.contentDocument!.documentElement.clientWidth;
    const pageEnd = width - Math.max(16, (width - 720) / 2);
    const headings = [...frame.contentDocument!.querySelectorAll('main h1, [data-ca="sheet"] h2')].map((heading) => {
      let text: Node = heading;
      while (text.lastChild) text = text.lastChild;
      const rect = (from: number, to: number) => {
        const range = frame.contentDocument!.createRange();
        range.setStart(text, from);
        range.setEnd(text, to);
        return range.getBoundingClientRect();
      };
      const word = text.textContent!.split(" ")[0]!.length;
      return {
        size: parseFloat(frame.contentWindow!.getComputedStyle(text.parentElement!).fontSize),
        end: rect(0, text.textContent!.length).right,
        lineEnd: heading.closest('[data-ca="sheet"]')
          ? find('[data-ca="sheet"] .ca-icon-button').getBoundingClientRect().left
          : pageEnd,
        broken: rect(0, 1).top !== rect(word - 1, word).top,
      };
    });
    const shown = (selector: string, pseudo?: string) =>
      frame.contentDocument!.querySelector(selector) !== null &&
      frame.contentWindow!.getComputedStyle(find(selector), pseudo).webkitTextFillColor !== "rgba(0, 0, 0, 0)";
    const initials = frame.contentDocument!.createRange();
    initials.selectNodeContents(find(".ca-avatar"));
    // The name and the label wrap out of their box's one line when they aren't shown.
    const textOf = (selector: string) => {
      const box = find(selector).getBoundingClientRect();
      const range = frame.contentDocument!.createRange();
      range.selectNodeContents(find(`${selector} .ca-brand-text`));
      const text = range.getBoundingClientRect();
      const line = find(`${selector} .ca-brand-text`).getBoundingClientRect();
      return {
        shown: box.width > 0 && text.top < box.bottom,
        whole: text.right <= box.right + 0.5,
        width: box.width,
        lineFits: line.top >= box.top - 0.5 && line.bottom <= box.bottom + 0.5,
      };
    };
    const name = textOf('[data-ca="brand-name"]');
    const label = textOf('[data-ca="brand-label"]');
    results[frame.id] = {
      name: !name.shown ? "hidden" : name.whole ? "whole" : "cut",
      nameWidth: name.width,
      labelShown: label.shown,
      linesFit: name.lineFits && label.lineFits,
      placeholderShown: shown("#ca-post-title", "::placeholder"),
      searchShown: shown('[data-ca="search-input"]', "::placeholder"),
      headings,
      circle: find(".ca-avatar").getBoundingClientRect().width,
      initials: initials.getBoundingClientRect().width,
      accountRoom: pageEnd - find('[data-ca="account-button"]').getBoundingClientRect().right,
    };
  }
  document.body.textContent = `RESULTS${JSON.stringify(results)}RESULTS`;
}

it.skipIf(!chrome && !process.env.CI)(
  "fits the header, the headings and the placeholders at 320px with large text",
  async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      Response.json(
        url.startsWith("/api/session")
          ? { viewer: { displayName: "Maya R.", admin: false } }
          : url === "/api/posts/1"
            ? { post: POST }
            : {
                posts: [POST],
                nextCursor: null,
                counts: { all: 1, open: 1, planned: 0, in_progress: 0, done: 0, declined: 0 },
              },
      ),
    );
    let frames = "";
    for (const [id, options] of Object.entries<Options>(CASES)) {
      const srcdoc = (await page(options)).replaceAll("&", "&amp;").replaceAll('"', "&quot;");
      frames += `<iframe id="${id}" width="${options.width ?? 320}" height="640" srcdoc="${srcdoc}"></iframe>`;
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

      // Beside a logo, a name that doesn't fit ends in an ellipsis while there's room for about 8 letters.
      expect(measured.normal).toMatchObject({ name: "whole", placeholderShown: true, circle: 24 });
      expect(measured.short.name).toBe("whole");
      expect(measured.long.name).toBe("hidden");
      expect(measured.largest.name).toBe("hidden");
      expect(measured.longWithoutLogo.name).toBe("cut");
      expect(measured.longNormal.name).toBe("cut");
      expect(measured.longWide).toMatchObject({ name: "cut", labelShown: false });
      expect(measured.longBackLink.name).toBe("hidden");
      expect(measured.longBackLinkWithoutLogo.name).toBe("cut");
      expect(measured.longBackLinkWithoutLogo.nameWidth).toBeGreaterThan(48); // a few letters and the ellipsis
      expect(measured.ownStyle).toMatchObject({ name: "whole", labelShown: true, linesFit: true });
      expect(measured.largest.placeholderShown).toBe(false);
      expect(measured.normal.searchShown).toBe(true);
      expect(measured.largest.searchShown).toBe(false);

      // A heading wraps at full size, at normal text 28px, 22px for a post and 18px in the sheet. Only a word wider than
      // the line makes it smaller, down to body text, 16px; only a word too wide even then is broken.
      expect(measured.severalWords.headings).toMatchObject([
        { size: 56, broken: false },
        { size: 36, broken: false },
      ]);
      for (const [{ headings }, full] of [
        [measured.longWord, 56],
        [measured.longWordMissing, 56],
        [measured.longWordPost, 44],
      ] as const) {
        expect(headings[0]!.size).toBeGreaterThan(32);
        expect(headings[0]!.size).toBeLessThan(full);
        expect(headings[0]!.broken).toBe(false);
      }
      expect(measured.tooLong.headings).toMatchObject([
        { size: 32, broken: true },
        { size: 32, broken: true },
      ]);
      for (const { headings } of Object.values(measured)) {
        for (const { end, lineEnd } of headings) expect(end).toBeLessThanOrEqual(lineEnd);
      }
      for (const { circle, initials, accountRoom } of Object.values(measured)) {
        expect(initials).toBeLessThan(circle);
        expect(accountRoom).toBeGreaterThan(-0.5);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
  90_000,
);
