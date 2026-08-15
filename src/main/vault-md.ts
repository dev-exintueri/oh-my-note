import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { toPosix } from "../shared/path-mirror";

export function listVaultMarkdown(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      if (name === ".git" || name === "node_modules" || name === ".config") continue;
      const abs = join(dir, name);
      if (statSync(abs).isDirectory()) walk(abs);
      else if (name.toLowerCase().endsWith(".md")) out.push(toPosix(relative(root, abs)));
    }
  };
  walk(root);
  return out;
}
