import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { rebuildGraphFromVault, readGraphFile, writeGraphFile } from "../../src/main/doc-graph-store";

describe("doc-graph-store", () => {
  it("rebuilds from vault markdown and overwrites a corrupt file", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-graph-"));
    mkdirSync(join(root, "src"), { recursive: true });
    writeFileSync(
      join(root, "src/Home.md"),
      `---\nsource: src/Home.tsx\n---\n[[auth]]\n`,
      "utf8"
    );
    writeFileSync(join(root, "auth.md"), "# a\n", "utf8");
    mkdirSync(join(root, ".config"), { recursive: true });
    writeFileSync(join(root, ".config/graph.local.json"), "{not-json", "utf8");
    const graph = rebuildGraphFromVault(root);
    expect(graph.docs["src/Home.md"].out).toEqual(["auth.md"]);
    expect(readGraphFile(root)?.docs["auth.md"].source).toBeNull();
  });
});
