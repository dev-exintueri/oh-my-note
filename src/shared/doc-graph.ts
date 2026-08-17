import { readSourceFrontmatter } from "./main-doc";
import { toPosix } from "./path-mirror";
import { parseWikiLinks, wikiTargetRel } from "./wiki";

export type DocNode = { source: string | null; out: string[] };
export type DocGraph = { docs: Record<string, DocNode> };

export function emptyGraph(): DocGraph {
  return { docs: {} };
}

export function vaultFiles(graph: DocGraph): string[] {
  return Object.keys(graph.docs);
}

export function applyDoc(
  graph: DocGraph,
  relPath: string,
  content: string,
  vaultFiles?: readonly string[]
): DocGraph {
  const posix = toPosix(relPath);
  const files = Object.keys(graph.docs);
  const vault = vaultFiles
    ? [...vaultFiles]
    : files.includes(posix)
      ? files
      : [...files, posix];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const link of parseWikiLinks(content)) {
    const target = wikiTargetRel(link.target, vault);
    if (target == null || seen.has(target)) continue;
    seen.add(target);
    out.push(target);
  }
  return {
    docs: {
      ...graph.docs,
      [posix]: { source: readSourceFrontmatter(content), out },
    },
  };
}

export function rebuildGraph(files: { relPath: string; content: string }[]): DocGraph {
  const vault = files.map((file) => toPosix(file.relPath));
  return files.reduce(
    (graph, file) => applyDoc(graph, file.relPath, file.content, vault),
    emptyGraph()
  );
}

export function removeDoc(graph: DocGraph, relPath: string): DocGraph {
  const docs = { ...graph.docs };
  delete docs[toPosix(relPath)];
  return { docs };
}

export function mainsFromGraph(graph: DocGraph): { relPath: string; sourceRel: string }[] {
  const out: { relPath: string; sourceRel: string }[] = [];
  for (const [relPath, node] of Object.entries(graph.docs)) {
    if (node.source) out.push({ relPath, sourceRel: toPosix(node.source) });
  }
  return out;
}

export function incoming(graph: DocGraph, relPath: string): string[] {
  const posix = toPosix(relPath);
  return Object.entries(graph.docs)
    .filter(([, node]) => node.out.includes(posix))
    .map(([fromRel]) => fromRel);
}

function noteTitle(relPath: string): string {
  const base = toPosix(relPath).split("/").pop() ?? relPath;
  return base.replace(/\.md$/i, "");
}

export function ensureWikiTargets(
  graph: DocGraph,
  fromRel: string,
  createFiles: boolean
): { graph: DocGraph; created: string[] } {
  const node = graph.docs[toPosix(fromRel)];
  if (!node) return { graph, created: [] };
  const created: string[] = [];
  let next = graph;
  for (const rel of node.out) {
    if (rel in next.docs) continue;
    created.push(rel);
    next = applyDoc(next, rel, `# ${noteTitle(rel)}\n`);
  }
  return { graph: next, created: createFiles ? created : [] };
}

export function hopsFromMains(
  graph: DocGraph,
  mainRels: string[]
): { fromRel: string; toRel: string }[] {
  const hops: { fromRel: string; toRel: string }[] = [];
  for (const fromRel of mainRels) {
    const node = graph.docs[toPosix(fromRel)];
    if (!node) continue;
    for (const toRel of node.out) {
      if (toRel in graph.docs) hops.push({ fromRel: toPosix(fromRel), toRel });
    }
  }
  return hops;
}

export function isOrphan(graph: DocGraph, relPath: string): boolean {
  const posix = toPosix(relPath);
  const node = graph.docs[posix];
  return node != null && node.source == null && incoming(graph, posix).length === 0;
}
