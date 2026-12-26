// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { publicConfig, resolveConfig } from "../../src/config/resolve";
import { App } from "../../src/web/App";

// The post page's row of images, laid out by headless Chrome in a 390px wide frame. Skipped where
// there's no Chrome, except on CI.
const chrome = [
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((path) => path && existsSync(path));

// Tall, square, wide, and one too wide for the row.
const SHAPES = [
  [600, 1300],
  [900, 900],
  [1600, 900],
  [2400, 300],
] as const;

const css = ["theme/contract.css", "web/styles/board.css", "web/styles/moderation.css", "web/styles/images.css"]
  .map((file) => readFileSync(join(import.meta.dirname, "../../src", file), "utf8"))
  .join("\n");

interface Measured {
  row: number;
  gaps: number[];
  pictures: { width: number; height: number; buttonInside: boolean }[];
}

/** Runs in Chrome: measures the row and leaves the result in the page. */
function measure() {
  const frame = document.querySelector("iframe")!.contentDocument!;
  const items = [...frame.querySelectorAll<HTMLElement>(".ca-previews-track > li")];
  const now = () => {
    const boxes = items.map((item) => ({
      picture: item.querySelector("img")!.parentElement!.getBoundingClientRect(),
      button: item.querySelector(".ca-row-action")!.getBoundingClientRect(),
    }));
    return {
      row: frame.querySelector(".ca-previews-track")!.getBoundingClientRect().width,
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
  document.body.textContent = `RESULTS${JSON.stringify([plain, now()])}RESULTS`;
}

it.skipIf(!chrome && !process.env.CI)(
  "keeps the same small gap between a post's images, whatever their shapes",
  async () => {
    const at = "2026-10-02T00:00:00Z";
    const post = {
      ...{ id: 1, title: "Pin notes to a page", excerpt: "", details: "", status: "open", voteCount: 3 },
      ...{ author: { displayName: "Maya R." }, createdAt: at, updatedAt: at },
      images: SHAPES.map(([width, height]) => ({
        id: `${width}x${height}`,
        url: `/${width}x${height}`,
        width,
        height,
      })),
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
    await screen.findByRole("button", { name: "Image 4 of 4, enlarge" });
    await screen.findByText("Account: Ada");
    const body = document.body.innerHTML.replaceAll(
      /src="\/(\d+)x(\d+)"/g,
      `src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='$1' height='$2'/>"`,
    );
    const srcdoc = `<!doctype html><style>${css}</style>${body}`.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
    const dir = mkdtempSync(join(tmpdir(), "cherami-image-gap-"));
    try {
      const file = join(dir, "page.html");
      const frame = `<iframe width="390" height="800" srcdoc="${srcdoc}"></iframe>`;
      writeFileSync(file, `<!doctype html><body>${frame}<script>onload = () => setTimeout(${measure}, 500)</script>`);
      const flags = ["--headless=new", "--no-sandbox", "--disable-gpu", `--user-data-dir=${join(dir, "profile")}`];
      const dom = execFileSync(chrome!, [...flags, "--virtual-time-budget=5000", "--dump-dom", `file://${file}`], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 60_000,
      });
      const [plain, contained] = JSON.parse(dom.split("RESULTS")[1]!) as [Measured, Measured];

      expect(plain.gaps).toHaveLength(3);
      for (const gap of plain.gaps) expect(gap).toBeCloseTo(8, 1);
      for (const [i, { width, height, buttonInside }] of plain.pictures.entries()) {
        expect(width).toBeLessThanOrEqual(plain.row);
        expect(width / height / (SHAPES[i]![0] / SHAPES[i]![1])).toBeCloseTo(1, 1);
        expect(buttonInside).toBe(true);
      }
      // Safari 27 left a gap because each picture's place got its width from the loaded file. Chrome
      // doesn't, so it measures again with the contents left out of that width: nothing may move.
      expect(contained).toEqual(plain);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
  90_000,
);
