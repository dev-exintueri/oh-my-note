import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { readSourceFrontmatter, renderMainDocTemplate } from "../shared/main-doc";
import { resolveMainDocRelPath, toPosix } from "../shared/path-mirror";
import { addRejected } from "../shared/rejected-mains";
import { planSourceActions } from "../shared/source-actions";
import { listFrontendFiles } from "./frontend-tree";
import { listVaultMarkdown } from "./vault-md";

type ScanArgs = {
  frontendRoot: string;
  docsRoot: string;
  createExt: string[];
  rejectExt: string[];
  ignore: string[];
  rejectedMains: string[];
};

type ScanResult = { created: string[]; createdRels: string[]; rejectedMains: string[] };

export function frontendSourcePersist(args: {
  prevRejected: string[];
  nextRejected: string[];
  createdRels: string[];
}): { writeLocal: boolean; writeGraph: boolean } {
  const { prevRejected, nextRejected, createdRels } = args;
  const writeLocal =
    prevRejected.length !== nextRejected.length ||
    prevRejected.some((item, i) => item !== nextRejected[i]);
  return { writeLocal, writeGraph: createdRels.length > 0 };
}

function collectExistingMains(docsRoot: string): {
  existing: { relPath: string; sourceRel: string }[];
  knownMains: Set<string>;
} {
  const existing: { relPath: string; sourceRel: string }[] = [];
  const knownMains = new Set<string>();
  try {
    for (const rel of listVaultMarkdown(docsRoot)) {
      try {
        const source = readSourceFrontmatter(readFileSync(join(docsRoot, rel), "utf8"));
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
  return { existing, knownMains };
}

function applyPlannedWrites(
  docsRoot: string,
  existing: { relPath: string; sourceRel: string }[],
  planned: { create: string[]; reject: string[] },
  rejectedMains: string[],
  onWillWrite?: (relPath: string) => void
): ScanResult {
  const created: string[] = [];
  const createdRels: string[] = [];
  for (const src of planned.create) {
    const rel = resolveMainDocRelPath(src, existing);
    const abs = join(docsRoot, rel);
    if (existsSync(abs)) continue;
    onWillWrite?.(rel);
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

  let nextRejected = rejectedMains;
  for (const src of planned.reject) {
    nextRejected = addRejected(nextRejected, src);
  }
  return { created, createdRels, rejectedMains: nextRejected };
}

export function scanFrontendSources(args: ScanArgs): ScanResult {
  const sources = listFrontendFiles(args.frontendRoot, args.ignore);
  const { existing, knownMains } = collectExistingMains(args.docsRoot);
  const planned = planSourceActions(sources, {
    createExt: args.createExt,
    rejectExt: args.rejectExt,
    ignore: args.ignore,
    rejectedMains: args.rejectedMains,
    knownMains,
  });
  return applyPlannedWrites(args.docsRoot, existing, planned, args.rejectedMains);
}

export function applyOneFrontendSource(
  args: ScanArgs & { sourceRel: string; onWillWrite?: (relPath: string) => void }
): ScanResult {
  const { existing, knownMains } = collectExistingMains(args.docsRoot);
  const planned = planSourceActions([args.sourceRel], {
    createExt: args.createExt,
    rejectExt: args.rejectExt,
    ignore: args.ignore,
    rejectedMains: args.rejectedMains,
    knownMains,
  });
  return applyPlannedWrites(
    args.docsRoot,
    existing,
    planned,
    args.rejectedMains,
    args.onWillWrite
  );
}
