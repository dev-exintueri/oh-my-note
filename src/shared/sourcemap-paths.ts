import { isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { toPosix } from "./path-mirror";
import { isProjectSource } from "./source-filter";

function isInsideRoot(absPath: string, root: string): boolean {
  const rel = relative(root, absPath);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

function sourceToAbs(source: string, frontendRoot: string): string | null {
  if (source.startsWith("file://")) {
    try {
      return fileURLToPath(source);
    } catch {
      return null;
    }
  }

  let rest = source;
  if (rest.startsWith("webpack://")) {
    rest = rest.slice("webpack://".length).replace(/^\/+/, "");
    const relIdx = rest.indexOf("./");
    if (relIdx >= 0) {
      rest = rest.slice(relIdx);
    } else if (!isAbsolute(rest) && !rest.startsWith(frontendRoot)) {
      return null;
    }
  }

  if (rest.startsWith("file://")) {
    try {
      return fileURLToPath(rest);
    } catch {
      return null;
    }
  }

  if (isAbsolute(rest)) {
    return rest;
  }

  return resolve(frontendRoot, rest);
}

export function extractSourcesFromSourceMap(
  map: { sources?: string[] },
  frontendRoot: string
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const source of map.sources ?? []) {
    const abs = sourceToAbs(source, frontendRoot);
    if (!abs || !isInsideRoot(abs, frontendRoot)) continue;
    const rel = toPosix(relative(frontendRoot, abs));
    if (!isProjectSource(rel, [])) continue;
    if (seen.has(rel)) continue;
    seen.add(rel);
    out.push(rel);
  }
  return out;
}
