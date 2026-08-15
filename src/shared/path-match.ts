/** True when absPath is exactly the vault-relative relPath (path-boundary safe). */
export function absMatchesRel(
  absPath: string,
  relPath: string,
  workspaceRoot?: string | null
): boolean {
  const abs = absPath.replaceAll("\\", "/");
  const rel = relPath.replaceAll("\\", "/").replace(/^\/+/, "");
  if (!rel) return false;

  if (workspaceRoot) {
    const root = workspaceRoot.replaceAll("\\", "/").replace(/\/+$/, "");
    if (abs === `${root}/${rel}`) return true;
    if (abs.startsWith(`${root}/`)) {
      return abs.slice(root.length + 1) === rel;
    }
    return abs === rel;
  }

  // Fallback without a known root: require a `/` boundary (rejects xa.md vs a.md).
  if (abs === rel) return true;
  const start = abs.length - rel.length;
  if (start <= 0) return false;
  return abs.endsWith(rel) && abs.charAt(start - 1) === "/";
}
