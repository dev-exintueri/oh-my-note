import type { Recents } from "./recents";

export type GuideKind = "page" | "recent" | "file" | "text" | "command" | "source";

export type GuideRun =
  | { type: "page"; path: string }
  | { type: "doc"; relPath: string }
  | { type: "command"; id: string };

export type GuideItem = {
  id: string;
  kind: GuideKind;
  label: string;
  detail?: string;
  score: number;
  run: GuideRun;
};

export type GuideCommand = { id: string; label: string };

export type GuideInput = {
  query: string;
  files: string[];
  sources: string[];
  textHits: { relPath: string; line: number; snippet: string }[];
  recents: Recents;
  commands: GuideCommand[];
};

function basename(relPath: string): string {
  const parts = relPath.split("/");
  return parts[parts.length - 1] ?? relPath;
}

function stem(fileName: string): string {
  return fileName.replace(/\.(md|tsx?|jsx?)$/i, "");
}

function includes(hay: string, needle: string): boolean {
  return hay.toLowerCase().includes(needle.toLowerCase());
}

function starts(hay: string, needle: string): boolean {
  return hay.toLowerCase().startsWith(needle.toLowerCase());
}

function fileScore(relPath: string, query: string): number | null {
  const name = basename(relPath);
  const base = stem(name);
  if (base.toLowerCase() === query.toLowerCase() || name.toLowerCase() === query.toLowerCase()) {
    return 100;
  }
  if (starts(base, query) || starts(name, query)) return 80;
  if (includes(relPath, query)) return 60;
  return null;
}

function normalizePagePathSafe(path: string): string {
  return path.startsWith("/") ? path : `/${path}`;
}

export function rankGuideItems(input: GuideInput): GuideItem[] {
  const q = input.query.trim();
  const items: GuideItem[] = [];

  if (q.length === 0) {
    for (const path of input.recents.pages) {
      items.push({
        id: `page:${path}`,
        kind: "page",
        label: path,
        score: 0,
        run: { type: "page", path },
      });
    }
    for (const relPath of input.recents.docs) {
      items.push({
        id: `recent:${relPath}`,
        kind: "recent",
        label: basename(relPath),
        detail: relPath,
        score: 0,
        run: { type: "doc", relPath },
      });
    }
    for (const command of input.commands) {
      items.push({
        id: `cmd:${command.id}`,
        kind: "command",
        label: command.label,
        score: 0,
        run: { type: "command", id: command.id },
      });
    }
    return items.slice(0, 50);
  }

  for (const relPath of input.files) {
    const score = fileScore(relPath, q);
    if (score == null) continue;
    items.push({
      id: `file:${relPath}`,
      kind: "file",
      label: basename(relPath),
      detail: relPath,
      score,
      run: { type: "doc", relPath },
    });
  }
  const sourceSet = new Set(input.sources.map((rel) => `/${rel.replace(/^\/+/, "")}`));
  for (const relPath of input.sources) {
    const score = fileScore(relPath, q);
    if (score == null) continue;
    const path = `/${relPath.replace(/^\/+/, "")}`;
    items.push({
      id: `source:${relPath}`,
      kind: "source",
      label: basename(relPath),
      detail: relPath,
      score,
      run: { type: "page", path },
    });
  }
  for (const path of input.recents.pages) {
    if (!includes(path, q)) continue;
    if (sourceSet.has(path) || sourceSet.has(normalizePagePathSafe(path))) continue;
    items.push({
      id: `page:${path}`,
      kind: "page",
      label: path,
      score: 70,
      run: { type: "page", path },
    });
  }
  for (const relPath of input.recents.docs) {
    if (input.files.includes(relPath)) continue;
    const score = fileScore(relPath, q);
    if (score == null) continue;
    items.push({
      id: `recent:${relPath}`,
      kind: "recent",
      label: basename(relPath),
      detail: relPath,
      score,
      run: { type: "doc", relPath },
    });
  }
  for (const hit of input.textHits) {
    items.push({
      id: `text:${hit.relPath}:${hit.line}`,
      kind: "text",
      label: basename(hit.relPath),
      detail: hit.snippet,
      score: 30,
      run: { type: "doc", relPath: hit.relPath },
    });
  }
  for (const command of input.commands) {
    if (!includes(command.label, q)) continue;
    items.push({
      id: `cmd:${command.id}`,
      kind: "command",
      label: command.label,
      score: starts(command.label, q) ? 55 : 40,
      run: { type: "command", id: command.id },
    });
  }

  return items.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label)).slice(0, 50);
}
