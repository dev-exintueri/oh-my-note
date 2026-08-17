import { writeGraphFile } from "./doc-graph-store";
import type { DocGraph } from "../shared/doc-graph";

export const GRAPH_WRITE_DEBOUNCE_MS = 300;

export function createDebouncedGraphWrite(options?: {
  delayMs?: number;
  write?: (root: string, graph: DocGraph) => void;
}): {
  schedule(root: string, graph: DocGraph): void;
  flush(): void;
  cancel(): void;
} {
  const delayMs = options?.delayMs ?? GRAPH_WRITE_DEBOUNCE_MS;
  const write = options?.write ?? writeGraphFile;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: { root: string; graph: DocGraph } | null = null;

  const clearTimer = (): void => {
    if (timer != null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const flush = (): void => {
    clearTimer();
    if (!pending) return;
    const { root, graph } = pending;
    pending = null;
    write(root, graph);
  };

  return {
    schedule(root, graph) {
      pending = { root, graph };
      clearTimer();
      timer = setTimeout(() => {
        timer = null;
        flush();
      }, delayMs);
    },
    flush,
    cancel() {
      clearTimer();
      pending = null;
    },
  };
}
