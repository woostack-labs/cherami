// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
/**
 * The internal links in the built site that lead nowhere: a page or file that isn't there, or an
 * anchor its page doesn't have. `files` is every built path, such as "docs/index.html"; `read`
 * returns a page's HTML. `extra` are more addresses that must work, such as where old ones
 * redirect. The home page's own `#…` links are its sample board's controls, so they're skipped.
 */
export function brokenLinks(files: string[], read: (file: string) => string, extra: string[] = []): string[] {
  const known = new Set(files);
  const pages = new Map(files.filter((file) => file.endsWith(".html")).map((file) => [file, read(file)]));
  const ids = new Map(
    [...pages].map(([file, html]) => [file, new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]!))]),
  );
  const broken = (from: string, href: string) => {
    const { pathname, hash } = new URL(href.replaceAll("&amp;", "&"), `https://site.invalid/${from}`);
    const path = decodeURIComponent(pathname).slice(1);
    const file = path === "" || path.endsWith("/") ? `${path}index.html` : path;
    if (!known.has(file)) return true;
    return hash.length > 1 && ids.has(file) && !ids.get(file)!.has(decodeURIComponent(hash.slice(1)));
  };
  const found = [...pages].flatMap(([file, html]) =>
    [...html.matchAll(/\shref="((?:\/(?!\/)|#)[^"]*)"/g)]
      .map((m) => m[1]!)
      .filter((href) => !(file === "index.html" && href.startsWith("#")) && broken(file, href))
      .map((href) => `${file}: ${href}`),
  );
  return [...new Set([...found, ...extra.filter((href) => broken("", href)).map((href) => `moved to: ${href}`)])];
}
