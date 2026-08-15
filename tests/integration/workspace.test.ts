import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { createWorkspace, openWorkspace, readLocal, readShared } from "../../src/main/workspace";
import { DEFAULT_CREATE_EXT, DEFAULT_REJECT_EXT } from "../../src/shared/ext-rules";

describe("createWorkspace", () => {
  it("git inits and writes .config files including gitignore", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-ws-"));
    createWorkspace(root, {
      frontend: {
        githubUrl: "https://github.com/org/the-app.git",
        startCommand: "npm run dev",
        origin: "http://localhost:5173",
        ignore: [],
        createExt: DEFAULT_CREATE_EXT,
        rejectExt: DEFAULT_REJECT_EXT,
      }
    });
    expect(readShared(root)).toEqual({
      frontend: {
        githubUrl: "https://github.com/org/the-app.git",
        startCommand: "npm run dev",
        origin: "http://localhost:5173",
        ignore: [],
        createExt: DEFAULT_CREATE_EXT,
        rejectExt: DEFAULT_REJECT_EXT,
      },
    });
    expect(readLocal(root)?.rejectedMains).toEqual([]);
    const gi = readFileSync(join(root, ".config", ".gitignore"), "utf8");
    expect(gi).toContain("settings.local.json");
    expect(gi).toContain("*.local.json");
    writeFileSync(join(root, ".config", "probe.local.json"), "x");
    execFileSync("git", ["-C", root, "add", "-A"]);
    const tracked = execFileSync("git", ["-C", root, "status", "--porcelain"], { encoding: "utf8" });
    expect(tracked).not.toMatch(/settings\.local\.json|probe\.local\.json/);
  });

  it("refuses a non-empty directory", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-ws-"));
    mkdirSync(join(root, "already"));
    expect(() =>
      createWorkspace(root, {
        frontend: {
          githubUrl: "https://github.com/org/the-app.git",
          startCommand: "npm run dev",
          origin: "http://localhost:5173",
          ignore: [],
          createExt: DEFAULT_CREATE_EXT,
          rejectExt: DEFAULT_REJECT_EXT,
        }
      })
    ).toThrow(/not empty|empty/i);
  });

  it("allows a directory that only contains Finder noise", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-ws-"));
    writeFileSync(join(root, ".DS_Store"), "");
    createWorkspace(root, {
      frontend: {
        githubUrl: "https://github.com/org/the-app.git",
        startCommand: "npm run dev",
        origin: "http://localhost:5173",
        ignore: [],
        createExt: DEFAULT_CREATE_EXT,
        rejectExt: DEFAULT_REJECT_EXT,
      },
    });
    expect(readShared(root).frontend.githubUrl).toContain("the-app");
  });

  it("tells the user to open an existing workspace instead of creating", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-ws-"));
    createWorkspace(root, {
      frontend: {
        githubUrl: "https://github.com/org/the-app.git",
        startCommand: "npm run dev",
        origin: "http://localhost:5173",
        ignore: [],
        createExt: DEFAULT_CREATE_EXT,
        rejectExt: DEFAULT_REJECT_EXT,
      },
    });
    expect(() =>
      createWorkspace(root, {
        frontend: {
          githubUrl: "https://github.com/org/the-app.git",
          startCommand: "npm run dev",
          origin: "http://localhost:5173",
          ignore: [],
          createExt: DEFAULT_CREATE_EXT,
          rejectExt: DEFAULT_REJECT_EXT,
        },
      })
    ).toThrow(/Open Workspace/);
  });
});

describe("openWorkspace", () => {
  it("openWorkspace throws SETTINGS_MISSING without settings.json", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-ws-"));
    expect(() => openWorkspace(root)).toThrow(/SETTINGS_MISSING/);
  });

  it("openWorkspace throws SETTINGS_INVALID when required frontend fields are missing", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-ws-"));
    mkdirSync(join(root, ".config"), { recursive: true });
    writeFileSync(join(root, ".config", "settings.json"), JSON.stringify({ frontend: {} }), "utf8");
    expect(() => openWorkspace(root)).toThrow(/SETTINGS_INVALID/);
  });

  it("openWorkspace accepts an empty githubUrl", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-ws-"));
    mkdirSync(join(root, ".config"), { recursive: true });
    writeFileSync(
      join(root, ".config", "settings.json"),
      JSON.stringify({ frontend: { githubUrl: "", startCommand: "", origin: "", ignore: [] } }),
      "utf8"
    );
    expect(openWorkspace(root).shared.frontend.githubUrl).toBe("");
  });
});
