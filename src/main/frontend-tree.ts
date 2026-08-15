import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { toPosix } from "../shared/path-mirror";
import { isProjectSource } from "../shared/source-filter";

export function listFrontendFiles(root: string, ignore: string[]): string[] {
  if (!root || !existsSync(root)) return [];
  const out: string[] = [];
  const walk = (dir: string): void => {
    let names: string[] = [];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      if (name === ".git" || name === "node_modules") continue;
      const abs = join(dir, name);
      let st;
      try {
        st = statSync(abs);
      } catch {
        continue;
      }
      if (st.isDirectory()) walk(abs);
      else {
        const rel = toPosix(relative(root, abs));
        if (isProjectSource(rel, ignore)) out.push(rel);
      }
    }
  };
  walk(root);
  return out;
}
