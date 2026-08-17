import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { applyDoc, type DocGraph } from "../shared/doc-graph";

export function adoptOrCreateWikiTarget(
  graph: DocGraph,
  rel: string,
  abs: string
): { graph: DocGraph; wrote: boolean } {
  if (existsSync(abs)) {
    return { graph: applyDoc(graph, rel, readFileSync(abs, "utf8")), wrote: false };
  }
  const body = `# ${basename(rel, ".md")}\n`;
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, body, "utf8");
  return { graph: applyDoc(graph, rel, body), wrote: true };
}
