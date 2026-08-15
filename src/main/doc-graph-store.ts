import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { rebuildGraph, type DocGraph } from "../shared/doc-graph";
import { listVaultMarkdown } from "./vault-md";

export const GRAPH_FILE = "graph.local.json";

const CONFIG_DIR = ".config";

export function graphPath(root: string): string {
  return join(root, CONFIG_DIR, GRAPH_FILE);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function readGraphFile(root: string): DocGraph | null {
  const path = graphPath(root);
  if (!existsSync(path)) return null;
  try {
    const raw: unknown = JSON.parse(readFileSync(path, "utf8"));
    const rec = asRecord(raw);
    if (!rec || asRecord(rec.docs) == null) return null;
    return raw as DocGraph;
  } catch {
    return null;
  }
}

export function writeGraphFile(root: string, graph: DocGraph): void {
  mkdirSync(join(root, CONFIG_DIR), { recursive: true });
  writeFileSync(graphPath(root), JSON.stringify(graph, null, 2) + "\n", "utf8");
}

export function rebuildGraphFromVault(root: string): DocGraph {
  const files: { relPath: string; content: string }[] = [];
  for (const relPath of listVaultMarkdown(root)) {
    try {
      files.push({ relPath, content: readFileSync(join(root, relPath), "utf8") });
    } catch {
      // skip unreadable markdown
    }
  }
  const graph = rebuildGraph(files);
  writeGraphFile(root, graph);
  return graph;
}
