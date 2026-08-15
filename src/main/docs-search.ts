import { readFileSync } from "node:fs";
import { join } from "node:path";
import { listVaultMarkdown } from "./vault-md";

const SNIPPET = 80;

export function searchMarkdown(
  root: string,
  query: string
): { relPath: string; line: number; snippet: string }[] {
  const q = query.trim();
  if (q.length === 0) return [];
  const needle = q.toLowerCase();
  const hits: { relPath: string; line: number; snippet: string }[] = [];
  for (const relPath of listVaultMarkdown(root)) {
    let text: string;
    try {
      text = readFileSync(join(root, relPath), "utf8");
    } catch {
      continue;
    }
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? "";
      if (!line.toLowerCase().includes(needle)) continue;
      hits.push({
        relPath,
        line: i + 1,
        snippet: line.trim().slice(0, SNIPPET),
      });
      break;
    }
  }
  return hits;
}
