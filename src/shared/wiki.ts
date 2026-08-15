// src/shared/wiki.ts
export type WikiLink = { raw: string; target: string; alias: string | null };
export type WikiResolve =
  | { kind: "exact" | "unique-basename"; relPath: string }
  | { kind: "broken" };

const WIKI_RE = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;

export function parseWikiLinks(markdown: string): WikiLink[] {
  const out: WikiLink[] = [];
  for (const m of markdown.matchAll(WIKI_RE)) {
    out.push({ raw: m[0], target: m[1].trim(), alias: m[2]?.trim() ?? null });
  }
  return out;
}

function stripMd(p: string): string {
  return p.replace(/\.md$/i, "");
}

export function resolveWikiTarget(target: string, files: string[]): WikiResolve {
  const want = target.replaceAll("\\", "/").replace(/\.md$/i, "");
  const exact = files.find((f) => stripMd(f) === want || f === want);
  if (exact) return { kind: "exact", relPath: exact };
  const base = want.split("/").pop() ?? want;
  const matches = files.filter((f) => {
    const b = (f.split("/").pop() ?? f).replace(/\.md$/i, "");
    return b === base;
  });
  if (matches.length === 1) return { kind: "unique-basename", relPath: matches[0] };
  return { kind: "broken" };
}

export function createPathForBrokenWiki(target: string): string {
  const t = target.replaceAll("\\", "/").replace(/\.md$/i, "");
  return `${t}.md`;
}

function isInsideVault(rel: string): boolean {
  const p = rel.replaceAll("\\", "/");
  if (p.startsWith("/") || p.startsWith("~")) return false;
  return !p.split("/").includes("..");
}

export function wikiTargetRel(target: string, vaultFiles: string[]): string | null {
  const resolved = resolveWikiTarget(target, vaultFiles);
  const rel = resolved.kind === "broken" ? createPathForBrokenWiki(target) : resolved.relPath;
  return isInsideVault(rel) ? rel : null;
}
