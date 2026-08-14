// tests/unit/path-mirror.test.ts
import { describe, expect, it } from "vitest";
import {
  collidedMainDocRelPath,
  defaultMainDocRelPath,
  resolveMainDocRelPath
} from "../../src/shared/path-mirror";

describe("defaultMainDocRelPath", () => {
  it("replaces the last extension with .md", () => {
    expect(defaultMainDocRelPath("src/pages/Home.tsx")).toBe("src/pages/Home.md");
  });

  it("normalizes backslashes to POSIX", () => {
    expect(defaultMainDocRelPath("src\\pages\\Home.tsx")).toBe("src/pages/Home.md");
  });
});

describe("resolveMainDocRelPath", () => {
  it("uses the default path when free", () => {
    expect(resolveMainDocRelPath("src/pages/Home.tsx", [])).toBe("src/pages/Home.md");
  });

  it("keeps the default path if it already maps to the same source", () => {
    expect(
      resolveMainDocRelPath("src/pages/Home.tsx", [
        { relPath: "src/pages/Home.md", sourceRel: "src/pages/Home.tsx" }
      ])
    ).toBe("src/pages/Home.md");
  });

  it("uses Name.ext.md when another source owns the default path", () => {
    expect(
      resolveMainDocRelPath("src/pages/Home.tsx", [
        { relPath: "src/pages/Home.md", sourceRel: "src/pages/Home.css" }
      ])
    ).toBe("src/pages/Home.tsx.md");
    expect(collidedMainDocRelPath("src/pages/Home.tsx")).toBe("src/pages/Home.tsx.md");
  });
});
