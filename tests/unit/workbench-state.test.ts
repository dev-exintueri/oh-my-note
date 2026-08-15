import { describe, expect, it } from "vitest";
import { settingsMode, startEnabled, visibleGuideCommands } from "../../src/shared/workbench-state";

describe("settingsMode", () => {
  it("maps welcome, create, edit, and workbench", () => {
    expect(settingsMode({ hasWorkspace: false, pendingRoot: null, settingsOpen: false })).toBe("welcome");
    expect(settingsMode({ hasWorkspace: false, pendingRoot: "/tmp/docs", settingsOpen: false })).toBe("create");
    expect(settingsMode({ hasWorkspace: true, pendingRoot: null, settingsOpen: true })).toBe("edit");
    expect(settingsMode({ hasWorkspace: true, pendingRoot: null, settingsOpen: false })).toBe("workbench");
  });

  it("prefers create when pendingRoot is set with an open workspace", () => {
    expect(settingsMode({ hasWorkspace: true, pendingRoot: "/tmp/docs", settingsOpen: false })).toBe("create");
  });
});

describe("startEnabled", () => {
  it("is false without a workspace", () => {
    expect(startEnabled(false)).toBe(false);
    expect(startEnabled(true)).toBe(true);
  });
});

describe("visibleGuideCommands", () => {
  it("hides server and sidebar commands without a workspace", () => {
    const ids = visibleGuideCommands({
      hasWorkspace: false,
      settingsOpen: false,
      serverRunning: false,
    }).map((c) => c.id);
    expect(ids).toEqual([
      "new-workspace",
      "open-workspace",
      "settings",
      "theme-dark",
      "theme-light",
      "theme-system",
    ]);
  });

  it("shows stop and back when those states are active", () => {
    const ids = visibleGuideCommands({
      hasWorkspace: true,
      settingsOpen: true,
      serverRunning: true,
    }).map((c) => c.id);
    expect(ids).toContain("stop-server");
    expect(ids).not.toContain("start-server");
    expect(ids).toContain("back-to-workbench");
  });

  it("shows back when pendingRoot is set even if settings are closed", () => {
    const ids = visibleGuideCommands({
      hasWorkspace: true,
      settingsOpen: false,
      serverRunning: false,
      pendingRoot: "/tmp/docs",
    }).map((c) => c.id);
    expect(ids).toContain("back-to-workbench");
  });
});
