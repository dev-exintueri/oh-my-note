// tests/unit/doc-group.test.ts
import { describe, expect, it } from "vitest";
import { rebuildGraph } from "../../src/shared/doc-graph";
import { recomputeGroup, withBacklinks } from "../../src/shared/doc-group";

const mains = new Map([
  ["src/Home.tsx", "src/Home.md"],
  ["src/useAuth.ts", "src/useAuth.md"]
]);

describe("recomputeGroup", () => {
  it("opens mains for loaded sources then one-hop wiki targets", () => {
    const { cards } = recomputeGroup({
      previous: [],
      loadedSources: ["src/Home.tsx"],
      mains,
      wikiHops: [{ fromRel: "src/Home.md", toRel: "concepts/auth.md" }],
    });
    expect(cards.map((c) => c.relPath)).toEqual(["src/Home.md", "concepts/auth.md"]);
    expect(cards.every((c) => c.backlinks.length === 0)).toBe(true);
  });

  it("closes a main when its source unloads and drops hops only that main owned", () => {
    const prev = recomputeGroup({
      previous: [],
      loadedSources: ["src/Home.tsx", "src/useAuth.ts"],
      mains,
      wikiHops: [{ fromRel: "src/Home.md", toRel: "concepts/auth.md" }],
    }).cards;
    const { cards, closed } = recomputeGroup({
      previous: prev,
      loadedSources: ["src/useAuth.ts"],
      mains,
      wikiHops: [],
    });
    expect(cards.map((c) => c.relPath)).toEqual(["src/useAuth.md"]);
    expect(closed.sort()).toEqual(["concepts/auth.md", "src/Home.md"]);
  });

  it("does not keep notes that are not mains or hops", () => {
    const { cards } = recomputeGroup({
      previous: [],
      loadedSources: ["src/Home.tsx"],
      mains,
      wikiHops: [],
    });
    expect(cards.map((c) => c.relPath)).toEqual(["src/Home.md"]);
  });

  it("attaches inbound wiki paths as backlinks", () => {
    const graph = rebuildGraph([
      { relPath: "src/Home.md", content: "---\nsource: src/Home.tsx\n---\n[[auth]]\n" },
      { relPath: "auth.md", content: "# a\n" },
    ]);
    const { cards } = recomputeGroup({
      previous: [],
      loadedSources: ["src/Home.tsx"],
      mains,
      wikiHops: [{ fromRel: "src/Home.md", toRel: "auth.md" }],
    });
    const withLinks = withBacklinks(cards, graph);
    expect(withLinks.find((c) => c.relPath === "auth.md")?.backlinks).toEqual(["src/Home.md"]);
  });
});
