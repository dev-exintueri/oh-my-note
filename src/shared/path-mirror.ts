// src/shared/path-mirror.ts
export function toPosix(p: string): string {
  return p.replaceAll("\\", "/");
}

export function defaultMainDocRelPath(sourceRelPath: string): string {
  const posix = toPosix(sourceRelPath);
  const slash = posix.lastIndexOf("/");
  const dir = slash >= 0 ? posix.slice(0, slash + 1) : "";
  const base = slash >= 0 ? posix.slice(slash + 1) : posix;
  const dot = base.lastIndexOf(".");
  const name = dot > 0 ? base.slice(0, dot) : base;
  return `${dir}${name}.md`;
}

export function collidedMainDocRelPath(sourceRelPath: string): string {
  return `${toPosix(sourceRelPath)}.md`;
}

export function resolveMainDocRelPath(
  sourceRelPath: string,
  existing: { relPath: string; sourceRel: string }[]
): string {
  const source = toPosix(sourceRelPath);
  const def = defaultMainDocRelPath(source);
  const owner = existing.find((e) => e.relPath === def);
  if (!owner || toPosix(owner.sourceRel) === source) return def;
  return collidedMainDocRelPath(source);
}
