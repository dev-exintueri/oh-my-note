import { describe, expect, it } from "vitest";
import {
  ensureSourceFrontmatter,
  readSourceFrontmatter,
  renderMainDocTemplate
} from "../../src/shared/main-doc";

describe("renderMainDocTemplate", () => {
  it("writes source frontmatter and a heading", () => {
    expect(renderMainDocTemplate("src/pages/Home.tsx")).toBe(
      "---\nsource: src/pages/Home.tsx\n---\n# Home.tsx\n"
    );
  });
});

describe("ensureSourceFrontmatter", () => {
  it("inserts source when missing and leaves other keys", () => {
    const input = "---\ntags: a\n---\nbody\n";
    const out = ensureSourceFrontmatter(input, "src/pages/Home.tsx");
    expect(readSourceFrontmatter(out)).toBe("src/pages/Home.tsx");
    expect(out).toContain("tags: a");
    expect(out).toContain("body");
  });

  it("does not rewrite body when source already present", () => {
    const input = "---\nsource: src/pages/Home.tsx\n---\n# custom\n";
    expect(ensureSourceFrontmatter(input, "src/pages/Home.tsx")).toBe(input);
  });
});
