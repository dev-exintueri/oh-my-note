import picomatch from "picomatch";

const TEXT_EXT = new Set([
  ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs",
  ".vue", ".svelte", ".css", ".scss", ".sass", ".less",
  ".json", ".html"
]);
const BINARY_EXT = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".ico",
  ".woff", ".woff2", ".ttf", ".eot", ".otf",
  ".wasm", ".map"
]);

function extOf(relPath: string): string {
  const base = relPath.replaceAll("\\", "/").split("/").pop() ?? "";
  const i = base.lastIndexOf(".");
  return i >= 0 ? base.slice(i).toLowerCase() : "";
}

export function isProjectSource(relPath: string, ignoreGlobs: string[]): boolean {
  const posix = relPath.replaceAll("\\", "/");
  if (posix.split("/").includes("node_modules")) return false;
  const ext = extOf(posix);
  if (ext === ".map" || BINARY_EXT.has(ext)) return false;
  if (!TEXT_EXT.has(ext)) return false;
  if (ignoreGlobs.some((g) => picomatch(g)(posix))) return false;
  return true;
}
