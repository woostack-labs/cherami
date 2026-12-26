// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { publicConfig, resolveConfig } from "../../src/config/resolve";
import { App } from "../../src/web/App";

// The post page's row of images, laid out by headless Chrome in 390px wide frames, one for each post.
// Skipped where there's no Chrome, except on CI.
const chrome = [
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((path) => path && existsSync(path));

type Shape = [width: number, height: number];
// Tall, square, wide, and one too wide for the row.
const MIXED: Shape[] = [
  [600, 1300],
  [900, 900],
  [1600, 900],
  [2400, 300],
];
// Less high than the admin's More (⋯) on it.
const FLAT: Shape[] = [[1200, 100]];

const css = ["theme/contract.css", "web/styles/board.css", "web/styles/moderation.css", "web/styles/images.css"]
  .map((file) => readFileSync(join(import.meta.dirname, "../../src", file), "utf8"))
  .join("\n");

interface Measured {
  row: number;
  /** How far the row scrolls up and down. */
  scrollsDown: number;
  gaps: number[];
  pictures: { width: number; height: number; buttonInside: boolean }[];
}

/** The post page as an admin sees it, as HTML, with files of those sizes for its images. */
async function page(shapes: Shape[]) {
  const at = "2026-10-02T00:00:00Z";
  const post = {
    ...{ id: 1, title: "Pin notes to a page", excerpt: "", details: "", status: "open", voteCount: 3 },
    ...{ author: { displayName: "Maya R." }, createdAt: at, updatedAt: at },
    images: shapes.map(([width, height]) => ({ id: `${width}x${height}`, url: `/${width}x${height}`, width, height })),
  };
  vi.stubGlobal("fetch", async (url: string) =>
    Response.json(url.startsWith("/api/session") ? { viewer: { displayName: "Ada", admin: true } } : { post }),
  );
  history.replaceState(null, "", "/posts/1");
  const config = resolveConfig({
    origin: "https://feedback.example.test",
    name: "Tern",
    backLink: { label: "Back to Tern", href: "https://example.test/" },
    host: { signInUrl: "https://example.test/sign-in?return_to={returnTo}" },
    images: true,
  });
  render(<App config={publicConfig(config)} />);
  await screen.findByRole("button", { name: `Image 1 of ${shapes.length}, enlarge` });
  await screen.findByText("Account: Ada");
  const body = document.body.innerHTML.replaceAll(
    /src="\/(\d+)x(\d+)"/g,
    `src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='$1' height='$2'/>"`,
  );
  cleanup();
  return `<!doctype html><style>${css}</style>${body}`;
}

/** Runs in Chrome: measures the row in each frame and leaves the results in the page. */
function measure() {
  const results = [...document.querySelectorAll("iframe")].map(({ contentDocument }) => {
    const track = contentDocument!.querySelector(".ca-previews-track")!;
    const items = [...track.querySelectorAll<HTMLElement>("li")];
    const now = () => {
      const boxes = items.map((item) => ({
        picture: item.querySelector("img")!.parentElement!.getBoundingClientRect(),
        button: item.querySelector(".ca-row-action")!.getBoundingClientRect(),
      }));
      return {
        row: track.getBoundingClientRect().width,
        scrollsDown: track.scrollHeight - track.clientHeight,
        gaps: boxes.slice(1).map(({ picture }, i) => picture.left - boxes[i]!.picture.right),
        pictures: boxes.map(({ picture, button }) => ({
          width: picture.width,
          height: picture.height,
          buttonInside: button.left >= picture.left && button.right <= picture.right && button.bottom <= picture.bottom,
        })),
      };
    };
    const plain = now();
    for (const item of items) item.style.contain = "inline-size";
    return [plain, now()];
  });
  document.body.textContent = `RESULTS${JSON.stringify(results)}RESULTS`;
}

it.skipIf(!chrome && !process.env.CI)(
  "keeps the same small gap between a post's images, whatever their shapes",
  async () => {
    let frames = "";
    for (const shapes of [MIXED, FLAT]) {
      const srcdoc = (await page(shapes)).replaceAll("&", "&amp;").replaceAll('"', "&quot;");
      frames += `<iframe width="390" height="800" srcdoc="${srcdoc}"></iframe>`;
    }
    const dir = mkdtempSync(join(tmpdir(), "cherami-image-gap-"));
    try {
      const file = join(dir, "page.html");
      writeFileSync(file, `<!doctype html><body>${frames}<script>onload = () => setTimeout(${measure}, 500)</script>`);
      const flags = ["--headless=new", "--no-sandbox", "--disable-gpu", `--user-data-dir=${join(dir, "profile")}`];
      const dom = execFileSync(chrome!, [...flags, "--virtual-time-budget=5000", "--dump-dom", `file://${file}`], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 60_000,
      });
      const [mixed, flat] = JSON.parse(dom.split("RESULTS")[1]!) as [plain: Measured, contained: Measured][];
      const [plain, contained] = mixed!;

      expect(plain.gaps).toHaveLength(3);
      for (const gap of plain.gaps) expect(gap).toBeCloseTo(8, 1);
      for (const [i, { width, height, buttonInside }] of plain.pictures.entries()) {
        expect(width).toBeLessThanOrEqual(plain.row);
        expect(width / height / (MIXED[i]![0] / MIXED[i]![1])).toBeCloseTo(1, 1);
        expect(buttonInside).toBe(true);
      }
      // Safari 27 left a gap because each picture's place got its width from the loaded file. Chrome
      // doesn't, so it measures again with the contents left out of that width: nothing may move.
      expect(contained).toEqual(plain);

      // The row makes room for the button on a flat picture, which keeps its shape: 358px wide, so 30px high.
      expect(flat![0].pictures[0]!.height).toBeCloseTo(358 / 12, 1);
      expect(flat![0].scrollsDown).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
  90_000,
);
