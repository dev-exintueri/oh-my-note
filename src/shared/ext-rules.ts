import picomatch from "picomatch";
import { isProjectSource } from "./source-filter";

export const DEFAULT_CREATE_EXT = [".ts", ".tsx", ".js", ".jsx", ".vue", ".svelte", ".html"];
export const DEFAULT_REJECT_EXT = [".css", ".scss", ".sass", ".less", ".json"];

export function normalizeExt(value: string): string {
  const t = value.trim().toLowerCase();
  if (t.length === 0) return "";
  return t.startsWith(".") ? t : `.${t}`;
}

export function parseExtList(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  return raw
    .filter((item): item is string => typeof item === "string")
    .map(normalizeExt)
    .filter((ext) => ext.length > 0);
}

function extOf(relPath: string): string {
  const base = relPath.replaceAll("\\", "/").split("/").pop() ?? "";
  const i = base.lastIndexOf(".");
  return i >= 0 ? base.slice(i).toLowerCase() : "";
}

export function classifySource(
  relPath: string,
  createExt: string[],
  rejectExt: string[],
  ignore: string[]
): "create" | "reject" | "ask" | "ignore" {
  const posix = relPath.replaceAll("\\", "/");
  if (posix.split("/").includes("node_modules")) return "ignore";
  if (ignore.some((g) => picomatch(g)(posix))) return "ignore";
  const ext = extOf(posix);
  if (createExt.includes(ext)) return "create";
  if (rejectExt.includes(ext)) return "reject";
  if (isProjectSource(posix, ignore)) return "ask";
  return "ignore";
}
