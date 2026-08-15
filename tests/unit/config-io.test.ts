import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyLocalFrontendPathPatch,
  mergeSharedSettingsPatch,
  readLocal,
  readShared,
} from "../../src/main/config-io";

function writeConfig(root: string, name: string, value: unknown): void {
  mkdirSync(join(root, ".config"), { recursive: true });
  writeFileSync(join(root, ".config", name), JSON.stringify(value), "utf8");
}

describe("readShared", () => {
  it("throws SETTINGS_INVALID when frontend is missing", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-cfg-"));
    writeConfig(root, "settings.json", {});
    expect(() => readShared(root)).toThrow(/SETTINGS_INVALID/);
  });

  it("allows missing startCommand and origin as empty strings", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-cfg-"));
    writeConfig(root, "settings.json", {
      frontend: { githubUrl: "https://github.com/org/the-app.git" },
    });
    expect(readShared(root)).toEqual({
      frontend: {
        githubUrl: "https://github.com/org/the-app.git",
        startCommand: "",
        origin: "",
        ignore: [],
      },
    });
  });

  it("throws SETTINGS_INVALID when required frontend fields are empty", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-cfg-"));
    writeConfig(root, "settings.json", {
      frontend: { githubUrl: "", startCommand: "npm run dev", origin: "http://localhost:5173" },
    });
    expect(() => readShared(root)).toThrow(/SETTINGS_INVALID/);
  });

  it("throws SETTINGS_INVALID for malformed JSON", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-cfg-"));
    mkdirSync(join(root, ".config"), { recursive: true });
    writeFileSync(join(root, ".config", "settings.json"), "{not-json", "utf8");
    expect(() => readShared(root)).toThrow(/SETTINGS_INVALID/);
  });

  it("returns valid settings and defaults ignore", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-cfg-"));
    writeConfig(root, "settings.json", {
      frontend: {
        githubUrl: "https://github.com/org/the-app.git",
        startCommand: "npm run dev",
        origin: "http://localhost:5173",
      },
    });
    expect(readShared(root)).toEqual({
      frontend: {
        githubUrl: "https://github.com/org/the-app.git",
        startCommand: "npm run dev",
        origin: "http://localhost:5173",
        ignore: [],
      },
    });
  });
});

describe("mergeSharedSettingsPatch", () => {
  const current = {
    frontend: {
      githubUrl: "https://github.com/org/the-app.git",
      startCommand: "npm run dev",
      origin: "http://localhost:5173",
      ignore: ["dist/**"],
    },
  };

  it("persists empty startCommand and origin and still skips empty githubUrl", () => {
    expect(
      mergeSharedSettingsPatch(current, {
        githubUrl: "",
        startCommand: "",
        origin: "",
        ignore: ["build/**"],
      })
    ).toEqual({
      frontend: {
        githubUrl: "https://github.com/org/the-app.git",
        startCommand: "",
        origin: "",
        ignore: ["build/**"],
      },
    });
  });

  it("keeps current ignore when the patch omits it", () => {
    expect(
      mergeSharedSettingsPatch(current, {
        githubUrl: "https://github.com/org/other.git",
        startCommand: "pnpm dev",
        origin: "http://localhost:3000",
      })
    ).toEqual({
      frontend: {
        githubUrl: "https://github.com/org/other.git",
        startCommand: "pnpm dev",
        origin: "http://localhost:3000",
        ignore: ["dist/**"],
      },
    });
  });
});

describe("applyLocalFrontendPathPatch", () => {
  it("does not treat an identical frontendPath as a change", () => {
    expect(applyLocalFrontendPathPatch("/app", "/app")).toEqual({
      ok: true,
      frontendPath: "/app",
      changed: false,
    });
  });

  it("reports a real frontendPath change", () => {
    expect(applyLocalFrontendPathPatch("/old", "/new")).toEqual({
      ok: true,
      frontendPath: "/new",
      changed: true,
    });
  });

  it("rejects clearing a stored frontendPath", () => {
    expect(applyLocalFrontendPathPatch("/app", "")).toEqual({
      ok: false,
      error: "empty",
    });
  });

  it("keeps an already-empty frontendPath without writing a change", () => {
    expect(applyLocalFrontendPathPatch("", "")).toEqual({
      ok: true,
      frontendPath: "",
      changed: false,
    });
  });

  it("ignores an omitted patch", () => {
    expect(applyLocalFrontendPathPatch("/app", undefined)).toEqual({
      ok: true,
      frontendPath: "/app",
      changed: false,
    });
  });
});

describe("readLocal", () => {
  it("returns null when the file is missing", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-cfg-"));
    expect(readLocal(root)).toBeNull();
  });

  it("throws SETTINGS_INVALID for a non-object document", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-cfg-"));
    writeConfig(root, "settings.local.json", []);
    expect(() => readLocal(root)).toThrow(/SETTINGS_INVALID/);
  });

  it("throws SETTINGS_INVALID for malformed JSON", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-cfg-"));
    mkdirSync(join(root, ".config"), { recursive: true });
    writeFileSync(join(root, ".config", "settings.local.json"), "null", "utf8");
    expect(() => readLocal(root)).toThrow(/SETTINGS_INVALID/);
  });

  it("fills missing optional fields with defaults", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-cfg-"));
    writeConfig(root, "settings.local.json", { frontendPath: "/tmp/app" });
    expect(readLocal(root)).toEqual({
      frontendPath: "/tmp/app",
      githubToken: null,
      rejectedMains: [],
      ui: {},
    });
  });
});
