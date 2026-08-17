import { describe, expect, it } from "vitest";
import {
  applyDoc,
  emptyGraph,
  ensureWikiTargets,
  hopsFromMains,
  incoming,
  isOrphan,
  mainsFromGraph,
  rebuildGraph,
  removeDoc,
} from "../../src/shared/doc-graph";

const home = `---
source: src/Home.tsx
---
# Home
[[auth]]
`;
const auth = `# auth\n`;

describe("doc-graph", () => {
  it("rebuilds source and outgoing links", () => {
    const graph = rebuildGraph([
      { relPath: "src/Home.md", content: home },
      { relPath: "auth.md", content: auth },
    ]);
    expect(graph.docs["src/Home.md"]).toEqual({ source: "src/Home.tsx", out: ["auth.md"] });
    expect(incoming(graph, "auth.md")).toEqual(["src/Home.md"]);
    expect(hopsFromMains(graph, ["src/Home.md"])).toEqual([
      { fromRel: "src/Home.md", toRel: "auth.md" },
    ]);
    expect(isOrphan(graph, "auth.md")).toBe(false);
  });

  it("treats notes with no source and no inbound links as orphans", () => {
    const graph = rebuildGraph([{ relPath: "lone.md", content: "# lone\n" }]);
    expect(isOrphan(graph, "lone.md")).toBe(true);
  });

  it("applies and removes a single doc", () => {
    let graph = rebuildGraph([{ relPath: "src/Home.md", content: home }]);
    graph = applyDoc(graph, "auth.md", auth);
    expect(incoming(graph, "auth.md")).toEqual(["src/Home.md"]);
    graph = applyDoc(graph, "src/Home.md", `---\nsource: src/Home.tsx\n---\n# Home\n`);
    expect(hopsFromMains(graph, ["src/Home.md"])).toEqual([]);
    graph = removeDoc(graph, "auth.md");
    expect(graph.docs["auth.md"]).toBeUndefined();
  });

  it("does not hop to missing files and ignores vault-escaping links", () => {
    const graph = rebuildGraph([
      {
        relPath: "src/Home.md",
        content: `---\nsource: src/Home.tsx\n---\n[[Missing]] [[../x]]\n`,
      },
    ]);
    expect(graph.docs["src/Home.md"].out).toEqual(["Missing.md"]);
    expect(hopsFromMains(graph, ["src/Home.md"])).toEqual([]);
  });

  it("records new wiki targets and lists them as created", () => {
    let graph = rebuildGraph([
      { relPath: "src/Home.md", content: "---\nsource: src/Home.tsx\n---\n# H\n" },
    ]);
    graph = applyDoc(graph, "src/Home.md", "---\nsource: src/Home.tsx\n---\n[[Related note]]\n");
    const result = ensureWikiTargets(graph, "src/Home.md", true);
    expect(result.created).toEqual(["Related note.md"]);
    expect(result.graph.docs["Related note.md"].source).toBeNull();
  });

  it("does not record outgoing links for unclosed wiki syntax", () => {
    const graph = applyDoc(emptyGraph(), "src/Home.md", "---\nsource: src/Home.tsx\n---\n[[Rel\n");
    expect(graph.docs["src/Home.md"].out).toEqual([]);
  });

  it("lists vault docs whose source frontmatter is set", () => {
    const graph = rebuildGraph([
      { relPath: "src/Home.md", content: home },
      { relPath: "auth.md", content: auth },
    ]);
    expect(mainsFromGraph(graph)).toEqual([{ relPath: "src/Home.md", sourceRel: "src/Home.tsx" }]);
  });

  it("resolves basename wiki links against the full vault on rebuild", () => {
    const graph = rebuildGraph([
      { relPath: "src/Home.md", content: "---\nsource: src/Home.tsx\n---\n[[auth]]\n" },
      { relPath: "concepts/auth.md", content: "# auth\n" },
    ]);
    expect(graph.docs["src/Home.md"].out).toEqual(["concepts/auth.md"]);
    expect(hopsFromMains(graph, ["src/Home.md"])).toEqual([
      { fromRel: "src/Home.md", toRel: "concepts/auth.md" },
    ]);
    expect(incoming(graph, "concepts/auth.md")).toEqual(["src/Home.md"]);
  });
});
