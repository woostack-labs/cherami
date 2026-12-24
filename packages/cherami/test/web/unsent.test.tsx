// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { publicConfig, resolveConfig } from "../../src/config/resolve";
import { App } from "../../src/web/App";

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
const jamie = { displayName: "Jamie Lin", admin: false };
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

beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    // Every write finds the session ended.
    if (init.method && init.method !== "GET") return Response.json({ error: "sign_in_required" }, { status: 401 });
    const { pathname } = new URL(url, location.origin);
    if (pathname.endsWith("/timeline")) return Response.json({ entries: [], nextCursor: null, count: 0 });
    if (pathname === "/api/posts") return Response.json({ posts: [post], counts, nextCursor: null });
    return Response.json({ post });
  });
});

/** A page load: what the last one left is gone, except the tab's storage. */
function load(path: string, viewer = jamie) {
  cleanup();
  history.replaceState(null, "", path);
  render(<App config={config} viewer={viewer} />);
}
const signInPage = () => screen.findByText("Sign in to open this board.");
const commentBox = () => screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Add a comment" });

describe("text in a form when an OpenID Connect session ends", () => {
  it("is back in the comment box after the same person signs in again, once", async () => {
    load("/posts/1");
    await userEvent.type(await commentBox(), "Six weeks, please");
    await userEvent.click(screen.getByRole("button", { name: "Comment" }));
    await signInPage();

    load("/posts/1");
    expect((await commentBox()).value).toBe("Six weeks, please");
    load("/posts/1");
    expect((await commentBox()).value).toBe("");
  });

  it("isn't shown to someone else", async () => {
    load("/posts/1");
    await userEvent.type(await commentBox(), "Six weeks, please");
    await userEvent.click(screen.getAllByRole("button", { name: /^Vote for/ })[0]!);
    await signInPage();

    load("/posts/1", { displayName: "Rowan Vale", admin: false });
    expect((await commentBox()).value).toBe("");
  });

  it("is back in the New post form", async () => {
    load("/");
    const open = async () => userEvent.click(await screen.findByRole("button", { name: "New post" }));
    await open();
    await userEvent.type(await screen.findByRole("textbox", { name: "Title" }), "Open on Sundays");
    await userEvent.click(screen.getByRole("button", { name: "Post" }));
    await signInPage();

    load("/");
    await open();
    expect((await screen.findByRole<HTMLInputElement>("textbox", { name: "Title" })).value).toBe("Open on Sundays");
  });
});
