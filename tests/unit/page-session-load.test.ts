import { describe, expect, it, vi } from "vitest";
import { mergeLoadedSources } from "../../src/shared/page-target";

describe("CDP merge contract used by PageSessionManager", () => {
  it("keeps the opened file when CDP emits later", () => {
    const emit = vi.fn();
    const forced = "src/pages/Home.tsx";
    emit(mergeLoadedSources(forced, []));
    emit(mergeLoadedSources(forced, ["src/pages/Home.tsx", "src/main.tsx"]));
    expect(emit.mock.calls[0]?.[0]).toEqual(["src/pages/Home.tsx"]);
    expect(emit.mock.calls[1]?.[0]).toEqual(["src/pages/Home.tsx", "src/main.tsx"]);
  });
});
