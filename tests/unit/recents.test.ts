import { describe, expect, it } from "vitest";
import { addRecent, addRecentDoc, emptyRecents, parseRecents, RECENTS_LIMIT } from "../../src/shared/recents";

describe("addRecent", () => {
  it("inserts at the front, drops duplicates, and caps at 20", () => {
    expect(addRecent(["b", "c"], "a")).toEqual(["a", "b", "c"]);
    expect(addRecent(["a", "b"], "b")).toEqual(["b", "a"]);
    const many = Array.from({ length: 25 }, (_, i) => `f${i}`);
    const next = addRecent(many, "new");
    expect(next[0]).toBe("new");
    expect(next).toHaveLength(RECENTS_LIMIT);
    expect(next).not.toContain("f24");
  });
});

describe("parseRecents", () => {
  it("returns empty arrays for junk and keeps valid strings", () => {
    expect(parseRecents(null)).toEqual({ docs: [], pages: [] });
    expect(parseRecents({ docs: ["Home.md", 1], pages: ["/x"] })).toEqual({
      docs: ["Home.md"],
      pages: ["/x"],
    });
  });
});

describe("addRecentDoc", () => {
  it("updates only docs", () => {
    const start = emptyRecents();
    const next = addRecentDoc(start, "src/Home.md");
    expect(next.docs).toEqual(["src/Home.md"]);
    expect(next.pages).toEqual([]);
  });
});
