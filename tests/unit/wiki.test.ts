// tests/unit/wiki.test.ts
import { describe, expect, it } from "vitest";
import {
  createPathForBrokenWiki,
  parseWikiLinks,
  resolveWikiTarget,
  wikiTargetRel
} from "../../src/shared/wiki";

describe("parseWikiLinks", () => {
  it("parses target and alias", () => {
    expect(parseWikiLinks("see [[Note|표시]] and [[path/to/Note]]")).toEqual([
      { raw: "[[Note|표시]]", target: "Note", alias: "표시" },
      { raw: "[[path/to/Note]]", target: "path/to/Note", alias: null }
    ]);
  });

  it("ignores unclosed wiki syntax", () => {
    expect(parseWikiLinks("[[Rel")).toEqual([]);
    expect(parseWikiLinks("see [[Related note and more")).toEqual([]);
  });
});

describe("resolveWikiTarget", () => {
  const files = ["src/pages/Home.md", "concepts/auth.md", "dup/a.md", "other/a.md"];

  it("prefers an exact relative path", () => {
    expect(resolveWikiTarget("concepts/auth", files)).toEqual({
      kind: "exact",
      relPath: "concepts/auth.md"
    });
  });

  it("uses a unique basename", () => {
    expect(resolveWikiTarget("Home", files)).toEqual({
      kind: "unique-basename",
      relPath: "src/pages/Home.md"
    });
  });

  it("is broken when missing or ambiguous", () => {
    expect(resolveWikiTarget("missing", files)).toEqual({ kind: "broken" });
    expect(resolveWikiTarget("a", files)).toEqual({ kind: "broken" });
  });
});

describe("createPathForBrokenWiki", () => {
  it("puts basename-only notes at the vault root", () => {
    expect(createPathForBrokenWiki("Note")).toBe("Note.md");
  });

  it("keeps relative paths", () => {
    expect(createPathForBrokenWiki("path/to/Note")).toBe("path/to/Note.md");
  });
});

describe("wikiTargetRel", () => {
  const files = ["src/Home.md"];

  it("returns the resolved path or a new vault-relative md path", () => {
    expect(wikiTargetRel("Home", files)).toBe("src/Home.md");
    expect(wikiTargetRel("Note", files)).toBe("Note.md");
  });

  it("rejects paths that leave the vault", () => {
    expect(wikiTargetRel("../secret", files)).toBeNull();
    expect(wikiTargetRel("/etc/passwd", files)).toBeNull();
  });
});
