import { existsSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { toPosix } from "./path-mirror";

export type PageTarget =
  | { kind: "file"; url: string; sourceRel: string }
  | { kind: "http"; url: string }
  | { kind: "none"; reason: "outside-root" | "no-target" };

export function joinOriginPath(origin: string, path: string): string {
  const base = origin.replace(/\/+$/, "");
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${base}${p}`;
}

export function normalizePagePath(path: string): string {
  return path.startsWith("/") ? path : `/${path}`;
}

function isInsideOrRoot(absPath: string, root: string): boolean {
  const rel = relative(root, absPath);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

function fileTarget(abs: string, frontendRoot: string): PageTarget {
  return {
    kind: "file",
    url: pathToFileURL(abs).href,
    sourceRel: toPosix(relative(frontendRoot, abs)),
  };
}

function asLocalAbs(path: string): string | null {
  if (!path.startsWith("file:")) return null;
  try {
    return fileURLToPath(path);
  } catch {
    return null;
  }
}

export function resolvePageTarget(input: {
  frontendRoot: string;
  path: string;
  origin: string;
}): PageTarget {
  const raw = input.path.trim();
  const origin = input.origin.trim();
  const root = input.frontendRoot.trim();
  const fromFile = asLocalAbs(raw);

  if (fromFile) {
    if (!root || !isInsideOrRoot(fromFile, resolve(root))) {
      return { kind: "none", reason: "outside-root" };
    }
    return resolveExisting(resolve(fromFile), resolve(root), origin, raw);
  }

  const rel = raw.replace(/^\/+/, "");
  if (rel.split(/[\\/]/).includes("..")) {
    return { kind: "none", reason: "outside-root" };
  }
  if (root && rel) {
    const abs = resolve(root, rel);
    if (!isInsideOrRoot(abs, resolve(root))) {
      return { kind: "none", reason: "outside-root" };
    }
    return resolveExisting(abs, resolve(root), origin, raw);
  }
  if (origin) return { kind: "http", url: joinOriginPath(origin, normalizePagePath(raw || "/")) };
  return { kind: "none", reason: "no-target" };
}

function resolveExisting(abs: string, root: string, origin: string, raw: string): PageTarget {
  if (existsSync(abs)) {
    const st = statSync(abs);
    if (st.isFile()) return fileTarget(abs, root);
    if (st.isDirectory()) {
      const rel = toPosix(relative(root, abs));
      if (rel !== "") {
        const index = join(abs, "index.html");
        if (existsSync(index) && statSync(index).isFile()) return fileTarget(index, root);
      }
    }
  }
  if (origin) return { kind: "http", url: joinOriginPath(origin, normalizePagePath(raw.startsWith("file:") ? "/" : raw)) };
  return { kind: "none", reason: "no-target" };
}

export function displayPathFor(target: PageTarget, rawPath: string, frontendRoot = ""): string {
  if (target.kind === "file") return `/${target.sourceRel}`;
  if (rawPath.startsWith("file:")) {
    const abs = asLocalAbs(rawPath);
    const root = frontendRoot.trim();
    if (abs && root) {
      const resolvedRoot = resolve(root);
      if (isInsideOrRoot(abs, resolvedRoot)) {
        const rel = toPosix(relative(resolvedRoot, abs));
        return normalizePagePath(rel || "/");
      }
    }
    return "/";
  }
  return normalizePagePath(rawPath || "/");
}

export function planSessionLoad(input: {
  frontendRoot: string;
  path: string;
  origin: string;
}): {
  displayPath: string;
  loadUrl: string | null;
  forcedSource: string | null;
  error: "outside-root" | "no-target" | null;
} {
  const target = resolvePageTarget(input);
  const displayPath = displayPathFor(target, input.path, input.frontendRoot);
  if (target.kind === "file") {
    return { displayPath, loadUrl: target.url, forcedSource: target.sourceRel, error: null };
  }
  if (target.kind === "http") {
    return { displayPath, loadUrl: target.url, forcedSource: null, error: null };
  }
  return { displayPath, loadUrl: null, forcedSource: null, error: target.reason };
}

export function mergeLoadedSources(forced: string | null, cdp: string[]): string[] {
  const out = forced ? [forced] : [];
  for (const src of cdp) {
    if (!out.includes(src)) out.push(src);
  }
  return out;
}
