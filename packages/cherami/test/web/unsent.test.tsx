// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { publicConfig, resolveConfig } from "../../src/config/resolve";
import { App } from "../../src/web/App";
import type { Viewer } from "../../src/web/api";

const config = publicConfig(
  resolveConfig({
    name: "Reading Room",
    url: "https://reading.example.test",
    comments: "signed-in",
    oidc: {
      mode: "standalone",
      freshBoard: true,
      environment: "test",
      issuer: "https://issuer.example.test",
      clientId: "reading-web",
      clientSecretEnv: "BOARD_OIDC_SECRET",
      approvedSubjects: ["reader-001"],
    },
  }),
);
const jamie: Viewer = { id: 1, displayName: "Jamie Lin", admin: false };
const post = {
  id: 1,
  title: "Longer loans",
  details: "",
  excerpt: "",
  status: "open",
  voteCount: 1,
  voted: false,
  canComment: true,
  author: { displayName: "Rowan Vale" },
  createdAt: "2026-11-01T00:00:00Z",
  updatedAt: "2026-11-01T00:00:00Z",
};
const counts = { all: 1, open: 1, planned: 0, in_progress: 0, done: 0, declined: 0 };

const refused = { status: 401, body: { error: "sign_in_required" } };
/** What reads answer once set: the session ended, or something else is wrong. */
let failing: { status: number; body: unknown } | null;

beforeEach(() => {
  sessionStorage.clear();
  failing = null;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const { pathname } = new URL(url, location.origin);
    if (pathname === "/api/session" && init.method === "DELETE") return Response.json({ viewer: null });
    // Every other write finds the session ended.
    const failure = init.method && init.method !== "GET" ? refused : failing;
    if (failure) return Response.json(failure.body, { status: failure.status });
    if (pathname.endsWith("/timeline")) return Response.json({ entries: [], nextCursor: "more", count: 0 });
    if (pathname === "/api/posts") return Response.json({ posts: [post], counts, nextCursor: "more" });
    return Response.json({ post });
  });
});

/** A page load: what the last one left is gone, except the tab's storage. */
function load(path: string, viewer = jamie) {
  cleanup();
  history.replaceState(null, "", path);
  render(<App config={config} viewer={viewer} />);
}
/** The plain sign-in page, with its one button and no notice. */
async function signInPage() {
  await screen.findByText("Sign in to open this board.");
  expect(screen.getAllByRole("button", { name: /^Sign in/ })).toHaveLength(1);
  expect(screen.queryByText("Please sign in again")).toBeNull();
}
/** That page once the session ended: focus on its heading tells a screen reader. */
async function sessionEndedPage() {
  await signInPage();
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 })));
}
const openNewPost = async () => userEvent.click(await screen.findByRole("button", { name: "New post" }));
const commentBox = () => screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Add a comment" });

describe("text in a form when an OpenID Connect session ends", () => {
  it("is back in the comment box after the same person signs in again, once", async () => {
    load("/posts/1");
    await userEvent.type(await commentBox(), "Six weeks, please");
    await userEvent.click(screen.getByRole("button", { name: "Comment" }));
    await sessionEndedPage();

    load("/posts/1");
    expect((await commentBox()).value).toBe("Six weeks, please");
    load("/posts/1");
    expect((await commentBox()).value).toBe("");
  });

  it("isn't shown to someone else", async () => {
    load("/posts/1");
    await userEvent.type(await commentBox(), "Six weeks, please");
    await userEvent.click(screen.getAllByRole("button", { name: /^Vote for/ })[0]!);
    await sessionEndedPage();

    load("/posts/1", { ...jamie, id: 2 });
    expect((await commentBox()).value).toBe("");
    expect(sessionStorage).toHaveLength(0);
  });

  it("isn't kept when the session answer has no person's number", async () => {
    load("/posts/1", { displayName: "Jamie Lin", admin: false });
    await userEvent.type(await commentBox(), "Six weeks, please");
    await userEvent.click(screen.getByRole("button", { name: "Comment" }));
    await sessionEndedPage();
    expect(sessionStorage).toHaveLength(0);
  });

  it("is back in the New post form", async () => {
    load("/");
    await openNewPost();
    await userEvent.type(await screen.findByRole("textbox", { name: "Title" }), "Open on Sundays");
    await userEvent.click(screen.getByRole("button", { name: "Post" }));
    await sessionEndedPage();

    load("/");
    await openNewPost();
    expect((await screen.findByRole<HTMLInputElement>("textbox", { name: "Title" })).value).toBe("Open on Sundays");
  });

  it("is back in the New post form when the list behind it found the session ended", async () => {
    load("/");
    await openNewPost();
    await userEvent.type(await screen.findByRole("textbox", { name: "Title" }), "Open on Sundays");
    failing = refused;
    act(() => {
      history.pushState(null, "", "/?sort=new");
      dispatchEvent(new PopStateEvent("popstate"));
    });
    await sessionEndedPage();

    failing = null;
    load("/?sort=new");
    await openNewPost();
    expect((await screen.findByRole<HTMLInputElement>("textbox", { name: "Title" })).value).toBe("Open on Sundays");
  });

  it("is gone after signing out", async () => {
    load("/posts/1");
    await userEvent.type(await commentBox(), "Six weeks, please");
    await userEvent.click(screen.getByRole("button", { name: "Account: Jamie Lin" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Sign out" }));
    await signInPage();
    expect(sessionStorage).toHaveLength(0);
  });
});

describe("a load refused because an OpenID Connect session ended", () => {
  it.each([
    ["the list", "/", "Show more"],
    ["the comments", "/posts/1", "Show more"],
  ])("shows the sign-in page, not a load error: more of %s", async (_what, path, name) => {
    load(path);
    const more = await screen.findByRole("button", { name: new RegExp(name) });
    failing = refused;
    await userEvent.click(more);
    await sessionEndedPage();
    expect(screen.queryByText(/Couldn’t load/)).toBeNull();
  });

  it.each(["/", "/?q=loans", "/posts/1"])("shows the sign-in page on opening %s", async (path) => {
    failing = refused;
    load(path);
    await sessionEndedPage();
    expect(screen.queryByText(/Couldn’t load/)).toBeNull();
  });

  it("still says it couldn't load for any other answer", async () => {
    failing = { status: 503, body: { error: "board_storage_unavailable" } };
    load("/");
    expect(await screen.findByText(/Couldn’t load/)).toBeTruthy();
    expect(screen.queryByText("Sign in to open this board.")).toBeNull();
  });
});
