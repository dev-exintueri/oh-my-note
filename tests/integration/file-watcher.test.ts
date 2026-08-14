import { mkdirSync, mkdtempSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WorkspaceWatcher } from "../../src/main/file-watcher";

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(
  pred: () => boolean,
  label: string,
  timeoutMs = 5_000
): Promise<void> {
  const start = Date.now();
  while (!pred()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`timeout waiting for ${label}`);
    }
    await sleep(50);
  }
}

describe("WorkspaceWatcher", () => {
  let watcher: WorkspaceWatcher | undefined;

  afterEach(() => {
    watcher?.close();
    watcher = undefined;
  });

  it(
    "emits doc-change, ignores self-writes briefly, then emits doc-delete",
    async () => {
      const docsRoot = mkdtempSync(join(tmpdir(), "omn-docs-"));
      const frontendRoot = mkdtempSync(join(tmpdir(), "omn-fe-"));
      mkdirSync(join(docsRoot, "notes"), { recursive: true });

      watcher = new WorkspaceWatcher();
      const changes: string[] = [];
      const deletes: string[] = [];
      watcher.on("doc-change", (p) => changes.push(resolve(p)));
      watcher.on("doc-delete", (p) => deletes.push(resolve(p)));
      watcher.watch(docsRoot, frontendRoot);

      // Allow chokidar to become ready before mutating files.
      await sleep(400);

      const mdPath = resolve(docsRoot, "notes", "a.md");
      writeFileSync(mdPath, "# hello\n");

      await waitFor(() => changes.includes(mdPath), "doc-change after write");
      expect(changes).toContain(mdPath);

      const beforeSelf = changes.length;
      watcher.markSelfWrite(mdPath);
      writeFileSync(mdPath, "# self write\n");
      await sleep(1_000);
      expect(changes.length).toBe(beforeSelf);

      // Wait out the remaining self-write ignore window (1.5s) before unlink.
      await sleep(600);

      unlinkSync(mdPath);
      await waitFor(() => deletes.includes(mdPath), "doc-delete after unlink");
      expect(deletes).toContain(mdPath);
    },
    15_000
  );

  it(
    "emits frontend-change for a source file write",
    async () => {
      const docsRoot = mkdtempSync(join(tmpdir(), "omn-docs-"));
      const frontendRoot = mkdtempSync(join(tmpdir(), "omn-fe-"));
      mkdirSync(join(frontendRoot, "src"), { recursive: true });

      watcher = new WorkspaceWatcher();
      const changes: string[] = [];
      watcher.on("frontend-change", (p) => changes.push(resolve(p)));
      watcher.watch(docsRoot, frontendRoot);

      await sleep(400);

      const tsxPath = resolve(frontendRoot, "src", "App.tsx");
      writeFileSync(tsxPath, "export const App = () => null;\n");

      await waitFor(
        () => changes.includes(tsxPath),
        "frontend-change after write"
      );
      expect(changes).toContain(tsxPath);
    },
    15_000
  );
});
