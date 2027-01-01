import { render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api, ApiError } from "../api/client";
import { ConnectionNotice } from "../components/ConnectionNotice";
import { useMethodMeta } from "../hooks/useMethodMeta";
import { readSavedCatalog, removeOfflineCopy, saveCatalog } from "../offline/offlineCopy";
import { useCatalogStore } from "../store/catalog";
import { useBackendConnectionStore, waitForBackendReady, watchNetwork } from "../store/connection";
import type { ChapterInfo, MethodCatalog, MethodMeta } from "../types/api";
import { fakeCaches } from "./fakeCaches";

const catalog = (theory: string): MethodCatalog => ({
  chapters: [{ id: "ch1_nonlinear", number: 1, title: "Non-linear Equations" } as ChapterInfo],
  methods: [{ id: "bisection", name: "Bisection Method", theory } as MethodMeta],
});
const HEALTHY = { status: "ok", service: "nms", version: "0.1.0" };

let online = true;
let caches: ReturnType<typeof fakeCaches>;

beforeEach(() => {
  online = true;
  caches = fakeCaches();
  vi.stubGlobal("caches", caches);
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  vi.spyOn(api, "health").mockImplementation(async () => {
    if (!online) throw new ApiError("no network", { code: "network_error" });
    return HEALTHY;
  });
  vi.spyOn(api, "getCatalog").mockResolvedValue(catalog("new"));
  vi.spyOn(api, "getMethod").mockResolvedValue(catalog("new").methods[0]);
  useBackendConnectionStore.setState({ status: "checking", error: undefined });
  useCatalogStore.setState({ chapters: [], methods: [], status: "idle", fromCopy: false });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("without internet", () => {
  it("opens the saved chapters and methods", async () => {
    await saveCatalog(catalog("saved"));
    online = false;
    await useCatalogStore.getState().load();
    await waitFor(() => expect(useCatalogStore.getState().status).toBe("ready"));
    expect(useCatalogStore.getState().methods[0].theory).toBe("saved");

    const { result } = renderHook(() => useMethodMeta("bisection"));
    await waitFor(() => expect(result.current.meta?.theory).toBe("saved"));
    expect(result.current.error).toBeUndefined();
  });

  it("says so at once instead of waiting for the server, and where solving would be", async () => {
    online = false;
    expect(await waitForBackendReady()).toBe(false);
    expect(useBackendConnectionStore.getState()).toMatchObject({
      status: "offline",
      error: { message: "You are offline." },
    });
    render(<ConnectionNotice />);
    expect(screen.getByRole("status")).toHaveTextContent(/offline.*connect to the internet/i);
  });

  it("explains a method that was never saved", async () => {
    online = false;
    const { result } = renderHook(() => useMethodMeta("bisection"));
    await waitFor(() => expect(result.current.error?.message).toBe("You are offline."));
  });

  it("connects by itself when the internet is back", async () => {
    online = false;
    await waitForBackendReady();
    const stop = watchNetwork();
    online = true;
    window.dispatchEvent(new Event("online"));
    await waitFor(() => expect(useBackendConnectionStore.getState().status).toBe("ready"));
    stop();
  });

  it("notices that the internet is gone", async () => {
    await waitForBackendReady();
    const stop = watchNetwork();
    online = false;
    window.dispatchEvent(new Event("offline"));
    await waitFor(() => expect(useBackendConnectionStore.getState().status).toBe("offline"));
    stop();
  });
});

describe("with internet", () => {
  it("replaces the copy by the server's answer and saves that", async () => {
    await saveCatalog(catalog("saved"));
    await useCatalogStore.getState().load();
    await waitFor(() => expect(useCatalogStore.getState().methods[0].theory).toBe("new"));
    expect(useCatalogStore.getState().fromCopy).toBe(false);
    await waitFor(async () => expect((await readSavedCatalog())?.methods[0].theory).toBe("new"));

    const { result } = renderHook(() => useMethodMeta("bisection"));
    await waitFor(() => expect(result.current.meta?.theory).toBe("new"));
  });

  it("does not keep showing a method that the server no longer has", async () => {
    await saveCatalog(catalog("saved"));
    vi.mocked(api.getMethod).mockRejectedValue(new ApiError("Not found.", { status: 404 }));
    const { result } = renderHook(() => useMethodMeta("bisection"));
    await waitFor(() => expect(result.current.error?.status).toBe(404));
    expect(result.current.meta).toBeUndefined();
  });
});

it("removes only the copies of this site", async () => {
  await saveCatalog(catalog("saved"));
  await caches.open("nms-app-1");
  await caches.open("another-app");
  expect(await removeOfflineCopy()).toBe(true);
  expect(await caches.keys()).toEqual(["another-app"]);
  expect(await removeOfflineCopy()).toBe(false);
});
