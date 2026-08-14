import { watch, type FSWatcher } from "chokidar";
import { relative, resolve } from "node:path";
import { isProjectSource } from "../shared/source-filter";

const SELF_WRITE_MS = 1_500;
const NODE_MODULES_RE = /(^|[\/])node_modules/;

export type WorkspaceWatchEvent =
  | "doc-change"
  | "doc-delete"
  | "frontend-change"
  | "frontend-delete";

type Listener = (absPath: string) => void;

function isMarkdown(absPath: string): boolean {
  return absPath.replaceAll("\\", "/").toLowerCase().endsWith(".md");
}

export class WorkspaceWatcher {
  private docsWatcher: FSWatcher | null = null;
  private frontendWatcher: FSWatcher | null = null;
  private selfWrites = new Map<string, number>();
  private listeners = new Map<WorkspaceWatchEvent, Listener[]>();

  on(event: WorkspaceWatchEvent, cb: Listener): void {
    const list = this.listeners.get(event) ?? [];
    list.push(cb);
    this.listeners.set(event, list);
  }

  markSelfWrite(absPath: string): void {
    this.selfWrites.set(resolve(absPath), Date.now());
  }

  private isIgnoredSelfWrite(absPath: string): boolean {
    const key = resolve(absPath);
    const markedAt = this.selfWrites.get(key);
    if (markedAt === undefined) return false;
    if (Date.now() - markedAt <= SELF_WRITE_MS) return true;
    this.selfWrites.delete(key);
    return false;
  }

  private emit(event: WorkspaceWatchEvent, absPath: string): void {
    const resolved = resolve(absPath);
    if (this.isIgnoredSelfWrite(resolved)) return;
    for (const cb of this.listeners.get(event) ?? []) {
      cb(resolved);
    }
  }

  watch(docsRoot: string, frontendRoot: string): void {
    this.close();

    const docs = resolve(docsRoot);
    const frontend = resolve(frontendRoot);
    const opts = {
      ignored: NODE_MODULES_RE,
      ignoreInitial: true,
      awaitWriteFinish: {
        stabilityThreshold: 100,
        pollInterval: 50,
      },
    };

    this.docsWatcher = watch(docs, opts);
    this.docsWatcher
      .on("add", (p) => {
        if (isMarkdown(p)) this.emit("doc-change", p);
      })
      .on("change", (p) => {
        if (isMarkdown(p)) this.emit("doc-change", p);
      })
      .on("unlink", (p) => {
        if (isMarkdown(p)) this.emit("doc-delete", p);
      });

    this.frontendWatcher = watch(frontend, opts);
    this.frontendWatcher
      .on("add", (p) => {
        const rel = relative(frontend, p);
        if (isProjectSource(rel, [])) this.emit("frontend-change", p);
      })
      .on("change", (p) => {
        const rel = relative(frontend, p);
        if (isProjectSource(rel, [])) this.emit("frontend-change", p);
      })
      .on("unlink", (p) => {
        const rel = relative(frontend, p);
        if (isProjectSource(rel, [])) this.emit("frontend-delete", p);
      });
  }

  close(): void {
    void this.docsWatcher?.close();
    void this.frontendWatcher?.close();
    this.docsWatcher = null;
    this.frontendWatcher = null;
  }
}
