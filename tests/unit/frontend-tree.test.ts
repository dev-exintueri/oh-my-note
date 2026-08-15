import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { listFrontendFiles } from "../../src/main/frontend-tree";

describe("listFrontendFiles", () => {
  it("lists project sources and skips node_modules, git, binaries, and ignore", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-ft-"));
    mkdirSync(join(root, "src"), { recursive: true });
    mkdirSync(join(root, "node_modules", "x"), { recursive: true });
    mkdirSync(join(root, ".git"), { recursive: true });
    writeFileSync(join(root, "index.html"), "<html></html>");
    writeFileSync(join(root, "src", "Home.tsx"), "export {}");
    writeFileSync(join(root, "src", "logo.png"), "x");
    writeFileSync(join(root, "skip.ts"), "export {}");
    writeFileSync(join(root, "node_modules", "x", "a.js"), "1");
    writeFileSync(join(root, ".git", "config"), "1");
    expect(listFrontendFiles(root, ["skip.ts"]).sort()).toEqual(["index.html", "src/Home.tsx"]);
  });

  it("returns [] when the root is missing", () => {
    expect(listFrontendFiles(join(tmpdir(), "omn-missing-fe"), [])).toEqual([]);
  });

  it("skips a directory whose relative path matches an ignore glob", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-ft-ign-"));
    mkdirSync(join(root, "build"), { recursive: true });
    mkdirSync(join(root, "src"), { recursive: true });
    writeFileSync(join(root, "build", "out.ts"), "export {}");
    writeFileSync(join(root, "src", "app.ts"), "export {}");
    expect(listFrontendFiles(root, ["build"])).toEqual(["src/app.ts"]);
  });

  it("does not follow directory symlinks", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-ft-link-"));
    mkdirSync(join(root, "src"), { recursive: true });
    writeFileSync(join(root, "src", "a.ts"), "export {}");
    symlinkSync(join(root, "src"), join(root, "loop"));
    expect(listFrontendFiles(root, []).sort()).toEqual(["src/a.ts"]);
  });
});
