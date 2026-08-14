// tests/unit/doc-group.test.ts
import { describe, expect, it } from "vitest";
import { recomputeGroup } from "../../src/shared/doc-group";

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
      userOpened: []
    });
    expect(cards.map((c) => c.relPath)).toEqual(["src/Home.md", "concepts/auth.md"]);
  });

  it("closes a main when its source unloads and drops hops only that main owned", () => {
    const prev = recomputeGroup({
      previous: [],
      loadedSources: ["src/Home.tsx", "src/useAuth.ts"],
      mains,
      wikiHops: [{ fromRel: "src/Home.md", toRel: "concepts/auth.md" }],
      userOpened: []
    }).cards;
    const { cards, closed } = recomputeGroup({
      previous: prev,
      loadedSources: ["src/useAuth.ts"],
      mains,
      wikiHops: [],
      userOpened: []
    });
    expect(cards.map((c) => c.relPath)).toEqual(["src/useAuth.md"]);
    expect(closed.sort()).toEqual(["concepts/auth.md", "src/Home.md"]);
  });

  it("keeps user-opened cards until file delete (caller omits them from userOpened)", () => {
    const { cards } = recomputeGroup({
      previous: [],
      loadedSources: ["src/Home.tsx"],
      mains,
      wikiHops: [],
      userOpened: ["notes/scratch.md"]
    });
    expect(cards.map((c) => c.relPath)).toContain("notes/scratch.md");
  });
});
