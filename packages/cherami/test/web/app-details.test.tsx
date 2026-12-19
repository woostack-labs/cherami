// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import example from "../../../../examples/demo-host/cherami.config";
import { publicConfig, resolveConfig } from "../../src/config/resolve";
import type { AppDetail } from "../../src/host/app-details";
import { uploadImage, type UploadedImage } from "../../src/web/api";
import { App } from "../../src/web/App";
import { takeLaunch } from "../../src/web/auth";

vi.mock(import("../../src/web/api"), async (original) => ({
  ...(await original()),
  uploadImage: vi.fn<typeof uploadImage>(),
}));

const config = publicConfig(resolveConfig({ ...example, appDetails: true, images: false, comments: false }));
const withImages = publicConfig(resolveConfig({ ...example, appDetails: true, images: true, comments: false }));
const viewer = { displayName: "Morgan", admin: false };
const post = {
  id: 7,
  title: "Posted feedback",
  details: "Public post text.",
  status: "open",
  voteCount: 1,
  voted: true,
  author: { displayName: "Morgan" },
  createdAt: "2026-10-01T00:00:00Z",
  updatedAt: "2026-10-01T00:00:00Z",
};
const fields = [
  { label: "App build", value: "demo-42" },
  { label: "Error code", value: "DEMO-E17" },
];
const COUNTS = { all: 1, open: 1, planned: 0, in_progress: 0, done: 0, declined: 0 };
const binding = "sample-binding";
let calls: { path: string; method: string; init: RequestInit; body: unknown }[];
let shownFields: AppDetail[];
let match: boolean;
let checkResponse: () => Promise<Response>;
let adminResponse: () => Promise<Response>;
let draftResponse: (token: string) => Promise<Response>;
let saveResponse: () => Promise<Response>;

beforeEach(() => {
  calls = [];
  vi.mocked(uploadImage).mockReset();
  shownFields = fields;
  match = true;
  checkResponse = async () => Response.json({ match });
  adminResponse = async () => Response.json({ fields: shownFields });
  draftResponse = async () => Response.json({ viewer, draft: { fields: shownFields, binding } });
  saveResponse = async () => Response.json({ post }, { status: 201 });
  sessionStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const path = new URL(url, location.origin).pathname;
      const method = init.method ?? "GET";
      const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ path, method, init, body });
      if (path === "/api/session" && method === "GET") return Response.json({ viewer });
      if (path === "/api/session" && method === "DELETE") return Response.json({ viewer: null });
      if (path === "/api/session/launch") return draftResponse(body.token);
      if (path === "/api/feedback-drafts/check") return checkResponse();
      if (path === "/api/feedback-drafts/post") return saveResponse();
      if (path === "/api/admin/posts/7/app-details") return adminResponse();
      if (path === "/api/posts/7") return Response.json({ post });
      return Response.json({ posts: [post], nextCursor: null, counts: COUNTS });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const dialog = () => screen.findByRole("dialog");
const consent = () => screen.getByRole<HTMLInputElement>("checkbox", { name: config.labels.includeAppDetails });
const button = (name: string) => screen.getByRole("button", { name });
const writes = () => calls.filter(({ path }) => path === "/api/feedback-drafts/post").map(({ body }) => body);
function launch(token = "sample-launch", images = false) {
  history.replaceState(null, "", `/#launch=${token}`);
  render(<App config={images ? withImages : config} launch={takeLaunch()} />);
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function pickImage(sheet: HTMLElement, file = new File(["image"], "demo.gif", { type: "image/gif" })) {
  await userEvent.upload(sheet.querySelector<HTMLInputElement>('input[type="file"]')!, file);
}
function privateRequests() {
  return calls.filter(({ path }) => path === "/api/admin/posts/7/app-details");
}

async function openPrivate() {
  await userEvent.click(await screen.findByRole("button", { name: "More for Posted feedback" }));
  await userEvent.click(await screen.findByRole("menuitem", { name: config.labels.viewPrivateAppDetails }));
  return dialog();
}

describe("the app-launched composer", () => {
  it("checks the cookie first, inspects without opting in, and publishes only on Post", async () => {
    launch();
    const sheet = await dialog();
    expect(location.hash).toBe("");
    expect(consent().checked).toBe(false);
    await userEvent.type(within(sheet).getByLabelText("Title"), "Typed title{Enter}");
    const body = within(sheet).getByLabelText(/^Details/);
    expect(document.activeElement).toBe(body);
    await userEvent.type(body, "Typed body.");
    await userEvent.click(button(config.labels.seeAppDetails));
    expect(await screen.findByText(fields[0]!.value)).toBeTruthy();
    expect(document.activeElement?.textContent).toBe(config.labels.appDetailsTitle);
    expect(writes()).toEqual([]);
    await userEvent.keyboard("{Escape}");
    expect(consent().checked).toBe(false);
    expect(screen.getByDisplayValue("Typed title")).toBeTruthy();
    expect(screen.getByDisplayValue("Typed body.")).toBeTruthy();
    expect(document.activeElement?.textContent).toBe(config.labels.seeAppDetails);
    await userEvent.click(button("Post"));
    await waitFor(() =>
      expect(writes()).toEqual([
        { binding, includeAppDetails: false, post: { title: "Typed title", details: "Typed body." } },
      ]),
    );
    expect(calls.find(({ path }) => path === "/api/feedback-drafts/check")?.init.cache).toBe("no-store");
  });

  it.each([false, true])("keeps selected fields, or posts without them when all removed (%s)", async (all) => {
    launch();
    await dialog();
    await userEvent.type(screen.getByLabelText("Title"), "Issue");
    await userEvent.click(consent());
    await userEvent.click(button(config.labels.seeAppDetails));
    await userEvent.click(button("Remove App build"));
    expect(screen.queryByText("demo-42")).toBeNull();
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Remove Error code");
    if (all) await userEvent.click(button(config.labels.removeAllDetails));
    else await userEvent.click(button(config.labels.backToDraft));
    expect(screen.queryByRole<HTMLInputElement>("checkbox")?.checked ?? null).toBe(all ? null : true);
    await userEvent.click(button("Post"));
    await waitFor(() =>
      expect(writes()).toEqual([
        {
          binding,
          post: { title: "Issue", details: "" },
          includeAppDetails: !all,
          ...(all ? {} : { fields: [fields[1]] }),
        },
      ]),
    );
  });

  it("opens an empty app draft without the compact consent UI and never restores it after reload", async () => {
    shownFields = [];
    launch();
    const sheet = await dialog();
    expect(sheet.hasAttribute("data-app-details")).toBe(false);
    expect(within(sheet).queryByRole("checkbox")).toBeNull();
    await userEvent.click(within(sheet).getByText("Cancel", { exact: true }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writes()).toEqual([]);
    cleanup();
    render(<App config={config} />);
    expect(await screen.findByRole("button", { name: /^Account: Morgan/ })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("suppresses fields when the live cookie no longer matches and discards a wrong-session submit", async () => {
    match = false;
    launch();
    expect(await screen.findByText(config.labels.appDraftEnded)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    match = true;
    saveResponse = async () => Response.json({ error: "draft_session_changed" }, { status: 403 });
    launch("next");
    await dialog();
    await userEvent.type(screen.getByLabelText("Title"), "Typed title");
    await userEvent.click(consent());
    await userEvent.click(button("Post"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writes()).toHaveLength(1);
    expect(document.body.textContent).not.toContain(fields[0]!.value);
  });

  it("hides private values after an inconclusive recheck, retries, and preserves the editor", async () => {
    launch();
    const sheet = await dialog();
    await userEvent.type(within(sheet).getByLabelText("Title"), "Keep this title");
    await userEvent.type(within(sheet).getByLabelText(/^Details/), "Keep this draft body.");
    await userEvent.click(consent());
    await userEvent.click(button(config.labels.seeAppDetails));
    expect(await screen.findByText("demo-42")).toBeTruthy();

    checkResponse = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(Response.json({ error: "app_details_unavailable" }, { status: 503 }))
      .mockResolvedValue(Response.json({ match: true }));
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(screen.queryByText("demo-42")).toBeNull();
    expect(screen.getByText(config.labels.appDetailsCheck)).toBeTruthy();
    expect(writes()).toEqual([]);
    await screen.findByText("demo-42", {}, { timeout: 3000 });
    expect(checkResponse).toHaveBeenCalledTimes(2);
    await userEvent.click(button(config.labels.backToDraft));
    expect(screen.getByDisplayValue("Keep this title")).toBeTruthy();
    expect(screen.getByDisplayValue("Keep this draft body.")).toBeTruthy();
    expect(consent().checked).toBe(true);
  });

  it("keeps Post locked when the network fails and discards only on a confirmed mismatch", async () => {
    launch();
    await dialog();
    await userEvent.type(screen.getByLabelText("Title"), "Not published");
    checkResponse = async () => {
      throw new TypeError("network unavailable");
    };
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(screen.getByDisplayValue("Not published")).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect((button("Post") as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(button("Post"));
    expect(writes()).toEqual([]);

    checkResponse = async () => Response.json({ match: false });
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    expect(await screen.findByText(config.labels.appDraftEnded)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(writes()).toEqual([]);
  });

  it("requires a fresh Post if rechecking starts while an earlier Post waits for images", async () => {
    const upload = deferred<UploadedImage>();
    vi.mocked(uploadImage).mockReturnValue(upload.promise);
    launch("with-images", true);
    const sheet = await dialog();
    await userEvent.type(within(sheet).getByLabelText("Title"), "With image");
    await pickImage(sheet);
    await userEvent.click(button("Post"));
    expect(button(config.labels.imagesStillUploading)).toBeTruthy();

    checkResponse = async () => Response.json({ error: "unavailable" }, { status: 503 });
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(screen.queryByRole("checkbox")).toBeNull();
    checkResponse = async () => Response.json({ match: true });
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    expect(consent().checked).toBe(false);
    await act(async () => {
      upload.resolve({ id: "kept-image", width: 1, height: 1 });
    });
    expect(writes()).toEqual([]);

    await userEvent.click(button("Post"));
    expect(writes()).toEqual([
      {
        binding,
        includeAppDetails: false,
        post: { title: "With image", details: "", images: ["kept-image"] },
      },
    ]);
  });

  it("never shows details from a superseded same-page launch", async () => {
    let resolve!: (response: Response) => void;
    draftResponse = (token) =>
      token === "first"
        ? new Promise((done) => {
            resolve = done;
          })
        : Promise.resolve(Response.json({ viewer, draft: { fields: [fields[1]], binding } }));
    launch("first");
    await waitFor(() => expect(resolve).toBeTypeOf("function"));
    await act(async () => {
      history.replaceState(null, "", "/#launch=second");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      resolve(Response.json({ viewer, draft: { fields: [fields[0]], binding } }));
    });
    await dialog();
    await userEvent.click(button(config.labels.seeAppDetails));
    expect(await screen.findByText(fields[1]!.value)).toBeTruthy();
    expect(screen.queryByText(fields[0]!.value)).toBeNull();
  });
});

describe("images in an app-launched draft", () => {
  it("releases the preview on close and does not upload after an outstanding decode finishes", async () => {
    const decode = deferred<ImageBitmap>();
    const closeBitmap = vi.fn<() => void>();
    const decodeImage = vi.fn<() => Promise<ImageBitmap>>(() => decode.promise);
    const draw = vi.spyOn(HTMLCanvasElement.prototype, "getContext");
    const revoke = vi.spyOn(URL, "revokeObjectURL");
    vi.stubGlobal("createImageBitmap", decodeImage);
    launch("with-images", true);
    const sheet = await dialog();
    await pickImage(sheet, new File(["image"], "demo.png", { type: "image/png" }));
    const preview = sheet.querySelector<HTMLImageElement>("[data-ca=image-pick] img")!.src;
    expect(decodeImage).toHaveBeenCalledTimes(1);
    await userEvent.click(within(sheet).getByText("Cancel", { exact: true }));
    expect(revoke).toHaveBeenCalledExactlyOnceWith(preview);
    await act(async () => {
      decode.resolve({ width: 1, height: 1, close: closeBitmap });
    });
    expect(closeBitmap).toHaveBeenCalledTimes(1);
    expect(draw).not.toHaveBeenCalled();
    expect(uploadImage).not.toHaveBeenCalled();
    expect(writes()).toEqual([]);
  });

  it("keeps picks in the inspector but aborts uploads and a queued Post on close", async () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL");
    const aborted = vi.fn<() => void>();
    vi.mocked(uploadImage).mockImplementation(
      (_blob, _progress, signal) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener(
            "abort",
            () => {
              aborted();
              reject(new Error("upload aborted"));
            },
            { once: true },
          );
        }),
    );
    launch("with-images", true);
    const sheet = await dialog();
    await userEvent.type(within(sheet).getByLabelText("Title"), "Keep pick during inspection");
    await pickImage(sheet);
    const preview = sheet.querySelector<HTMLImageElement>("[data-ca=image-pick] img")!.src;
    await userEvent.click(button(config.labels.seeAppDetails));
    await userEvent.click(button(config.labels.backToDraft));
    expect(screen.getByRole("button", { name: "Remove demo.gif" })).toBeTruthy();
    expect(revoke).not.toHaveBeenCalled();
    expect(aborted).not.toHaveBeenCalled();

    await userEvent.click(button("Post"));
    expect(button(config.labels.imagesStillUploading)).toBeTruthy();
    await userEvent.click(within(sheet).getByText("Cancel", { exact: true }));
    expect(aborted).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledExactlyOnceWith(preview);
    expect(writes()).toEqual([]);
  });
});

describe("private app details in the post menu", () => {
  it("only fetches on open, clears on dismissal/page hide, and reads fresh on reopening", async () => {
    history.replaceState(null, "", "/posts/7");
    render(<App config={config} viewer={{ ...viewer, admin: true }} />);
    await screen.findByRole("heading", { name: post.title });
    expect(privateRequests()).toHaveLength(0);
    const first = await openPrivate();
    expect(await within(first).findByText("demo-42")).toBeTruthy();
    expect(privateRequests()).toHaveLength(1);
    expect(privateRequests()[0]?.init.cache).toBe("no-store");
    await userEvent.click(within(first).getByRole("button", { name: "Close" }));
    expect(screen.queryByText("demo-42")).toBeNull();
    shownFields = [];
    const second = await openPrivate();
    expect(await within(second).findByText(config.labels.privateAppDetailsEmpty)).toBeTruthy();
    expect(privateRequests()).toHaveLength(2);
    act(() => window.dispatchEvent(new Event("pagehide")));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("closes on a server denial and never shows the action to a public reader", async () => {
    history.replaceState(null, "", "/posts/7");
    render(<App config={config} viewer={viewer} />);
    await screen.findByRole("heading", { name: post.title });
    expect(screen.queryByRole("button", { name: "More for Posted feedback" })).toBeNull();
    expect(privateRequests()).toHaveLength(0);
    cleanup();
    render(<App config={config} viewer={{ ...viewer, admin: true }} />);
    adminResponse = async () => Response.json({ error: "forbidden" }, { status: 403 });
    await userEvent.click(await screen.findByRole("button", { name: "More for Posted feedback" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: config.labels.viewPrivateAppDetails }));
    await waitFor(() => expect(privateRequests()).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
