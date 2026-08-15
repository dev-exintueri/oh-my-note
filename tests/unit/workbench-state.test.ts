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
  it("requires workspace, startCommand, and origin", () => {
    expect(startEnabled({ hasWorkspace: false, startCommand: "npm run dev", origin: "http://localhost:1" })).toBe(false);
    expect(startEnabled({ hasWorkspace: true, startCommand: "", origin: "http://localhost:1" })).toBe(false);
    expect(startEnabled({ hasWorkspace: true, startCommand: "npm run dev", origin: "" })).toBe(false);
    expect(startEnabled({ hasWorkspace: true, startCommand: "npm run dev", origin: "http://localhost:1" })).toBe(true);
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
      startCommand: "npm run dev",
      origin: "http://localhost:1",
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
      startCommand: "npm run dev",
      origin: "http://localhost:1",
    }).map((c) => c.id);
    expect(ids).toContain("back-to-workbench");
  });

  it("hides start-server when command or origin is empty", () => {
    const ids = visibleGuideCommands({
      hasWorkspace: true,
      settingsOpen: false,
      serverRunning: false,
      startCommand: "",
      origin: "",
    }).map((c) => c.id);
    expect(ids).not.toContain("start-server");
  });
});
