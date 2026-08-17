import { afterEach, describe, expect, it, vi } from "vitest";
import { createDebouncedGraphWrite } from "../../src/main/debounced-graph-write";
import { emptyGraph, type DocGraph } from "../../src/shared/doc-graph";

describe("createDebouncedGraphWrite", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not write until the debounce delay elapses", () => {
    vi.useFakeTimers();
    const writes: { root: string; graph: DocGraph }[] = [];
    const debounced = createDebouncedGraphWrite({
      delayMs: 300,
      write: (root, graph) => writes.push({ root, graph }),
    });
    const graph = emptyGraph();

    debounced.schedule("/docs", graph);
    expect(writes).toEqual([]);
    vi.advanceTimersByTime(299);
    expect(writes).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(writes).toEqual([{ root: "/docs", graph }]);
  });

  it("coalesces rapid schedules and flushes the latest graph on detach", () => {
    vi.useFakeTimers();
    const writes: { root: string; graph: DocGraph }[] = [];
    const debounced = createDebouncedGraphWrite({
      delayMs: 300,
      write: (root, graph) => writes.push({ root, graph }),
    });
    const first = emptyGraph();
    const second: DocGraph = { docs: { "a.md": { source: null, out: [] } } };

    debounced.schedule("/docs", first);
    debounced.schedule("/docs", second);
    expect(writes).toEqual([]);
    debounced.flush();
    expect(writes).toEqual([{ root: "/docs", graph: second }]);
    vi.advanceTimersByTime(300);
    expect(writes).toEqual([{ root: "/docs", graph: second }]);
  });
});
