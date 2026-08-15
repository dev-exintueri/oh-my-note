import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { readSourceFrontmatter, renderMainDocTemplate } from "../shared/main-doc";
import { resolveMainDocRelPath, toPosix } from "../shared/path-mirror";
import { addRejected } from "../shared/rejected-mains";
import { planSourceActions } from "../shared/source-actions";
import { listFrontendFiles } from "./frontend-tree";
import { listVaultMarkdown } from "./vault-md";

export function scanFrontendSources(args: {
  frontendRoot: string;
  docsRoot: string;
  createExt: string[];
  rejectExt: string[];
  ignore: string[];
  rejectedMains: string[];
}): { created: string[]; createdRels: string[]; rejectedMains: string[] } {
  const sources = listFrontendFiles(args.frontendRoot, args.ignore);
  const existing: { relPath: string; sourceRel: string }[] = [];
  const knownMains = new Set<string>();
  try {
    for (const rel of listVaultMarkdown(args.docsRoot)) {
      try {
        const source = readSourceFrontmatter(readFileSync(join(args.docsRoot, rel), "utf8"));
        if (!source) continue;
        const posix = toPosix(source);
        existing.push({ relPath: rel, sourceRel: posix });
        knownMains.add(posix);
      } catch {
        // skip unreadable markdown
      }
    }
  } catch {
    // empty vault
  }

  const planned = planSourceActions(sources, {
    createExt: args.createExt,
    rejectExt: args.rejectExt,
    ignore: args.ignore,
    rejectedMains: args.rejectedMains,
    knownMains,
  });

  const created: string[] = [];
  const createdRels: string[] = [];
  for (const src of planned.create) {
    const rel = resolveMainDocRelPath(src, existing);
    const abs = join(args.docsRoot, rel);
    if (existsSync(abs)) continue;
    try {
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, renderMainDocTemplate(src), "utf8");
    } catch {
      continue;
    }
    existing.push({ relPath: rel, sourceRel: toPosix(src) });
    created.push(src);
    createdRels.push(rel);
  }

  let rejectedMains = args.rejectedMains;
  for (const src of planned.reject) {
    rejectedMains = addRejected(rejectedMains, src);
  }
  return { created, createdRels, rejectedMains };
}
