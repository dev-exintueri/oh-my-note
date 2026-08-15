import { existsSync, readdirSync, type Dirent } from "node:fs";
import { join, relative } from "node:path";
import picomatch from "picomatch";
import { toPosix } from "../shared/path-mirror";
import { isProjectSource } from "../shared/source-filter";

function dirIgnored(relPosix: string, ignore: string[]): boolean {
  if (!relPosix) return false;
  return ignore.some((pattern) => {
    const isMatch = picomatch(pattern);
    return isMatch(relPosix) || isMatch(`${relPosix}/`) || isMatch(`${relPosix}/**`);
  });
}

export function listFrontendFiles(root: string, ignore: string[]): string[] {
  if (!root || !existsSync(root)) return [];
  const out: string[] = [];
  const walk = (dir: string): void => {
    let entries: Dirent[] = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (ent.name === ".git" || ent.name === "node_modules") continue;
      if (ent.isSymbolicLink()) continue;
      const abs = join(dir, ent.name);
      const rel = toPosix(relative(root, abs));
      if (ent.isDirectory()) {
        if (dirIgnored(rel, ignore)) continue;
        walk(abs);
      } else if (ent.isFile()) {
        if (isProjectSource(rel, ignore)) out.push(rel);
      }
    }
  };
  walk(root);
  return out;
}
