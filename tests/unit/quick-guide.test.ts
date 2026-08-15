import { describe, expect, it } from "vitest";
import { rankGuideItems, type GuideInput } from "../../src/shared/quick-guide";

const commands = [
  { id: "settings", label: "Settings" },
  { id: "start-server", label: "Start Server" },
  { id: "show-files", label: "Show Files" },
];

function input(partial: Partial<GuideInput>): GuideInput {
  return {
    query: "",
    files: [],
    sources: [],
    textHits: [],
    recents: { docs: [], pages: [] },
    commands,
    ...partial,
  };
}

describe("rankGuideItems", () => {
  it("orders empty query as pages, docs, then commands", () => {
    const items = rankGuideItems(
      input({
        recents: { docs: ["b.md", "a.md"], pages: ["/home", "/x"] },
      })
    );
    expect(items.map((item) => item.kind)).toEqual([
      "page",
      "page",
      "recent",
      "recent",
      "command",
      "command",
      "command",
    ]);
    expect(items[0]?.run).toEqual({ type: "page", path: "/home" });
    expect(items[2]?.run).toEqual({ type: "doc", relPath: "b.md" });
  });

  it("scores basename exact above prefix and drops non-matches", () => {
    const items = rankGuideItems(
      input({
        query: "Home",
        files: ["src/Home.md", "src/HomePage.md", "other.md"],
        commands: [{ id: "settings", label: "Settings" }],
      })
    );
    expect(items.map((item) => item.label)).toEqual(["Home.md", "HomePage.md"]);
    expect(items[0]?.score).toBe(100);
    expect(items[1]?.score).toBe(80);
  });

  it("dedupes recent+file as file when querying, keeps text rows", () => {
    const items = rankGuideItems(
      input({
        query: "auth",
        files: ["concepts/auth.md"],
        recents: { docs: ["concepts/auth.md"], pages: [] },
        textHits: [{ relPath: "concepts/auth.md", line: 3, snippet: "login auth flow" }],
        commands: [],
      })
    );
    expect(items.filter((item) => item.kind === "file")).toHaveLength(1);
    expect(items.filter((item) => item.kind === "recent")).toHaveLength(0);
    expect(items.filter((item) => item.kind === "text")).toHaveLength(1);
  });

  it("caps at 50", () => {
    const files = Array.from({ length: 80 }, (_, i) => `n${i}.md`);
    expect(rankGuideItems(input({ query: "n", files }))).toHaveLength(50);
  });

  it("ranks frontend sources and omits them on empty query", () => {
    expect(rankGuideItems(input({ sources: ["src/pages/Home.tsx"] })).some((item) => item.kind === "source")).toBe(
      false
    );
    const items = rankGuideItems(
      input({
        query: "Home",
        sources: ["src/pages/Home.tsx", "src/pages/HomePage.tsx"],
        recents: { docs: [], pages: ["/src/pages/Home.tsx"] },
        files: [],
        commands: [],
      })
    );
    expect(items.filter((item) => item.kind === "source")).toHaveLength(2);
    expect(items.filter((item) => item.kind === "page")).toHaveLength(0);
    expect(items[0]).toMatchObject({
      kind: "source",
      label: "Home.tsx",
      score: 100,
      run: { type: "page", path: "/src/pages/Home.tsx" },
    });
  });
});
