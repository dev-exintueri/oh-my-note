import { describe, expect, it, vi } from "vitest";
import { attachWorkspaceSession, reattachWatcherIfPathChanged, shouldScanFrontendOnPathPersist } from "../../src/main/workspace-session";

describe("attachWorkspaceSession", () => {
  it("stops the server and closes the watcher before watching the new workspace", () => {
    const calls: string[] = [];
    const server = { stop: () => calls.push("stop") };
    const watcher = {
      close: () => calls.push("close"),
      watch: () => calls.push("watch"),
    };

    attachWorkspaceSession({
      server,
      watcher,
      root: "/docs",
      frontendPath: "/frontend",
    });

    expect(calls).toEqual(["stop", "close", "watch"]);
  });

  it("stops the server and closes the watcher when the new workspace has no frontendPath", () => {
    const watcher = { close: vi.fn(), watch: vi.fn() };
    const server = { stop: vi.fn() };

    attachWorkspaceSession({
      server,
      watcher,
      root: "/other-docs",
      frontendPath: "",
    });

    expect(server.stop).toHaveBeenCalledOnce();
    expect(watcher.close).toHaveBeenCalledOnce();
    expect(watcher.watch).not.toHaveBeenCalled();
  });
});

describe("reattachWatcherIfPathChanged", () => {
  it("does nothing when frontendPath is unchanged", () => {
    const watcher = { close: vi.fn(), watch: vi.fn() };

    reattachWatcherIfPathChanged({
      watcher,
      root: "/docs",
      previousFrontendPath: "/frontend",
      nextFrontendPath: "/frontend",
    });

    expect(watcher.close).not.toHaveBeenCalled();
    expect(watcher.watch).not.toHaveBeenCalled();
  });

  it("closes and rewatches when frontendPath changes", () => {
    const calls: string[] = [];
    const watcher = {
      close: () => calls.push("close"),
      watch: (docsRoot: string, frontendRoot: string) => {
        calls.push(`watch:${docsRoot}:${frontendRoot}`);
      },
    };

    reattachWatcherIfPathChanged({
      watcher,
      root: "/docs",
      previousFrontendPath: "/old-frontend",
      nextFrontendPath: "/new-frontend",
    });

    expect(calls).toEqual(["close", "watch:/docs:/new-frontend"]);
  });

  it("does not close the watcher when the new frontendPath is empty", () => {
    const watcher = { close: vi.fn(), watch: vi.fn() };

    reattachWatcherIfPathChanged({
      watcher,
      root: "/docs",
      previousFrontendPath: "/frontend",
      nextFrontendPath: "",
    });

    expect(watcher.close).not.toHaveBeenCalled();
    expect(watcher.watch).not.toHaveBeenCalled();
  });
});

describe("shouldScanFrontendOnPathPersist", () => {
  it("scans when frontendPath is first saved to a non-empty path", () => {
    expect(shouldScanFrontendOnPathPersist("", "/frontend")).toBe(true);
  });

  it("does not scan when frontendPath is unchanged", () => {
    expect(shouldScanFrontendOnPathPersist("/frontend", "/frontend")).toBe(false);
  });

  it("scans when frontendPath changes to a different non-empty path", () => {
    expect(shouldScanFrontendOnPathPersist("/old", "/new")).toBe(true);
  });

  it("does not scan when the new frontendPath is empty", () => {
    expect(shouldScanFrontendOnPathPersist("/frontend", "")).toBe(false);
    expect(shouldScanFrontendOnPathPersist("", "")).toBe(false);
  });
});
