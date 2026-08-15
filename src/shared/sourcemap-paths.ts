import { isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { toPosix } from "./path-mirror";
import { isProjectSource } from "./source-filter";

function isInsideRoot(absPath: string, root: string): boolean {
  const rel = relative(root, absPath);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

function webpackRest(source: string): string | null {
  let rest = source.slice("webpack://".length).replace(/^\/+/, "");
  const relIdx = rest.indexOf("./");
  if (relIdx >= 0) {
    rest = rest.slice(relIdx);
  } else if (!isAbsolute(rest)) {
    return null;
  }
  return rest;
}

function pathFromHref(href: string): string | null {
  if (href.startsWith("file://")) {
    try {
      return fileURLToPath(href);
    } catch {
      return null;
    }
  }
  try {
    return decodeURIComponent(new URL(href).pathname);
  } catch {
    return href;
  }
}

function absUnderFrontend(pathLike: string, frontendRoot: string): string | null {
  if (isAbsolute(pathLike) && isInsideRoot(pathLike, frontendRoot)) {
    return pathLike;
  }
  const relish = pathLike.replace(/^\/+/, "");
  if (!relish) return null;
  const abs = resolve(frontendRoot, relish);
  return isInsideRoot(abs, frontendRoot) ? abs : null;
}

function sourceToAbs(source: string, frontendRoot: string, scriptUrl?: string): string | null {
  let candidate = source;
  if (candidate.startsWith("webpack://")) {
    const rest = webpackRest(candidate);
    if (rest == null) return null;
    candidate = rest;
  }

  if (scriptUrl) {
    try {
      const resolved = new URL(candidate, scriptUrl);
      const fromUrl = pathFromHref(resolved.href);
      if (fromUrl) {
        const abs = absUnderFrontend(fromUrl, frontendRoot);
        if (abs) return abs;
      }
    } catch {
      // fall through to path rules
    }
  }

  if (candidate.startsWith("file://")) {
    const fromFile = pathFromHref(candidate);
    return fromFile ? absUnderFrontend(fromFile, frontendRoot) : null;
  }

  return absUnderFrontend(candidate, frontendRoot);
}

export function extractSourcesFromSourceMap(
  map: { sources?: string[] },
  frontendRoot: string,
  scriptUrl?: string
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const source of map.sources ?? []) {
    const abs = sourceToAbs(source, frontendRoot, scriptUrl);
    if (!abs) continue;
    const rel = toPosix(relative(frontendRoot, abs));
    if (!isProjectSource(rel, [])) continue;
    if (seen.has(rel)) continue;
    seen.add(rel);
    out.push(rel);
  }
  return out;
}
