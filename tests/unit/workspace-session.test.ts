import { describe, expect, it, vi } from "vitest";
import { attachWorkspaceSession, reattachWatcherIfPathChanged } from "../../src/main/workspace-session";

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

  it("closes the watcher and does not watch when the new frontendPath is empty", () => {
    const watcher = { close: vi.fn(), watch: vi.fn() };

    reattachWatcherIfPathChanged({
      watcher,
      root: "/docs",
      previousFrontendPath: "/frontend",
      nextFrontendPath: "",
    });

    expect(watcher.close).toHaveBeenCalledOnce();
    expect(watcher.watch).not.toHaveBeenCalled();
  });
});
