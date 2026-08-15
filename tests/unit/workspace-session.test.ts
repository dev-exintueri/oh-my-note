import { describe, expect, it, vi } from "vitest";
import { attachWorkspaceSession } from "../../src/main/workspace-session";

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
