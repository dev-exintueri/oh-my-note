import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { applyDoc, emptyGraph, ensureWikiTargets } from "../../src/shared/doc-graph";
import { adoptOrCreateWikiTarget } from "../../src/main/wiki-targets";

describe("adoptOrCreateWikiTarget", () => {
  it("keeps existing disk content when the graph lacks the node", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-wiki-"));
    const rel = "Related note.md";
    const abs = join(root, rel);
    const existing = "# keep me\n\noriginal body\n";
    writeFileSync(abs, existing, "utf8");

    const graph = applyDoc(emptyGraph(), "src/Home.md", "---\nsource: src/Home.tsx\n---\n[[Related note]]\n");
    const ensured = ensureWikiTargets(graph, "src/Home.md", true);
    expect(ensured.created).toEqual([rel]);
    expect(ensured.graph.docs[rel]).toEqual({ source: null, out: [] });

    const result = adoptOrCreateWikiTarget(ensured.graph, rel, abs);
    expect(existsSync(abs)).toBe(true);
    expect(readFileSync(abs, "utf8")).toBe(existing);
    expect(result.wrote).toBe(false);
    expect(result.graph.docs[rel]).toEqual({ source: null, out: [] });
    expect(readFileSync(abs, "utf8")).not.toBe("# Related note\n");
  });

  it("creates a title stub when the target file is missing", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-wiki-"));
    const rel = "Related note.md";
    const abs = join(root, rel);

    const graph = applyDoc(emptyGraph(), "src/Home.md", "[[Related note]]\n");
    const ensured = ensureWikiTargets(graph, "src/Home.md", true);
    const result = adoptOrCreateWikiTarget(ensured.graph, rel, abs);

    expect(result.wrote).toBe(true);
    expect(readFileSync(abs, "utf8")).toBe("# Related note\n");
    expect(result.graph.docs[rel]).toEqual({ source: null, out: [] });
  });
});
