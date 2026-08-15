import { afterEach, describe, expect, it, vi } from "vitest";
import {
  armDiscardPendingWrites,
  createDebouncedWrite,
  runUnmountWrite,
} from "../../src/renderer/lib/debounced-doc-write";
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

  it("treats /private/var and /var as the same mac prefix", () => {
    expect(absMatchesRel("/private/var/folders/x/docs/a.md", "a.md", "/var/folders/x/docs")).toBe(true);
    expect(absMatchesRel("/var/folders/x/docs/a.md", "a.md", "/private/var/folders/x/docs")).toBe(true);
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

describe("armDiscardPendingWrites", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("stays armed through replace unmounts then clears so later unmounts flush", () => {
    vi.useFakeTimers();
    const flag = { current: false };
    const writes: string[] = [];
    const duringReplace = createDebouncedWrite({
      delayMs: 400,
      write: (content) => writes.push(content),
    });
    const afterReplace = createDebouncedWrite({
      delayMs: 400,
      write: (content) => writes.push(content),
    });

    duringReplace.schedule("old vault dirty");
    armDiscardPendingWrites(flag);
    expect(flag.current).toBe(true);
    // Simulate DocCard unmount from setCards([]) during replace.
    runUnmountWrite(duringReplace, flag.current);
    expect(writes).toEqual([]);

    // First open / already-empty stack: clear must not wait on cards.length.
    vi.advanceTimersByTime(0);
    expect(flag.current).toBe(false);

    afterReplace.schedule("new vault edit");
    runUnmountWrite(afterReplace, flag.current);
    expect(writes).toEqual(["new vault edit"]);
  });
});
