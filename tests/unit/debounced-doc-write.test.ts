import { afterEach, describe, expect, it, vi } from "vitest";
import { createDebouncedWrite } from "../../src/renderer/lib/debounced-doc-write";

describe("createDebouncedWrite", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("flushes a pending write instead of discarding on cleanup", () => {
    vi.useFakeTimers();
    const writes: string[] = [];
    const debounced = createDebouncedWrite({
      delayMs: 400,
      write: (content) => writes.push(content),
    });

    debounced.schedule("latest edit");
    debounced.flush();

    expect(writes).toEqual(["latest edit"]);
    vi.advanceTimersByTime(400);
    expect(writes).toEqual(["latest edit"]);
  });

  it("writes after the debounce delay when not flushed early", () => {
    vi.useFakeTimers();
    const writes: string[] = [];
    const debounced = createDebouncedWrite({
      delayMs: 400,
      write: (content) => writes.push(content),
    });

    debounced.schedule("a");
    debounced.schedule("b");
    expect(writes).toEqual([]);
    vi.advanceTimersByTime(400);
    expect(writes).toEqual(["b"]);
  });
});
