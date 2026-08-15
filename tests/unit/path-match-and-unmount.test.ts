import { afterEach, describe, expect, it, vi } from "vitest";
import { createDebouncedWrite, runUnmountWrite } from "../../src/renderer/lib/debounced-doc-write";
import { absMatchesRel } from "../../src/shared/path-match";

describe("absMatchesRel", () => {
  it("matches a vault abs path to its full relative path", () => {
    expect(absMatchesRel("/vault/notes/a.md", "notes/a.md", "/vault")).toBe(true);
    expect(absMatchesRel("/vault/a.md", "a.md", "/vault")).toBe(true);
  });

  it("rejects short suffix false-positives like xa.md vs a.md", () => {
    expect(absMatchesRel("/vault/notes/xa.md", "a.md", "/vault")).toBe(false);
    expect(absMatchesRel("/vault/notes/a.md", "a.md", "/vault")).toBe(false);
    expect(absMatchesRel("/vault/mynotes/a.md", "notes/a.md", "/vault")).toBe(false);
  });

  it("without root, still requires a path boundary", () => {
    expect(absMatchesRel("/vault/notes/xa.md", "a.md")).toBe(false);
    expect(absMatchesRel("/vault/notes/a.md", "notes/a.md")).toBe(true);
  });

  it("normalizes backslashes", () => {
    expect(absMatchesRel("C:\\vault\\notes\\a.md", "notes/a.md", "C:\\vault")).toBe(true);
  });
});

describe("runUnmountWrite", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("cancels instead of flushing when discardPending is true (workspace replace)", () => {
    vi.useFakeTimers();
    const writes: string[] = [];
    const debounced = createDebouncedWrite({
      delayMs: 400,
      write: (content) => writes.push(content),
    });
    debounced.schedule("dirty from old vault");
    runUnmountWrite(debounced, true);
    vi.advanceTimersByTime(400);
    expect(writes).toEqual([]);
  });

  it("flushes pending writes on normal unmount", () => {
    vi.useFakeTimers();
    const writes: string[] = [];
    const debounced = createDebouncedWrite({
      delayMs: 400,
      write: (content) => writes.push(content),
    });
    debounced.schedule("keep me");
    runUnmountWrite(debounced, false);
    expect(writes).toEqual(["keep me"]);
  });
});
