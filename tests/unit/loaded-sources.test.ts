import { describe, expect, it } from "vitest";
import { dropLoadedSource } from "../../src/shared/loaded-sources";

describe("dropLoadedSource", () => {
  it("removes a posix-normalized rel", () => {
    expect(dropLoadedSource(["src/App.tsx", "src/main.ts"], "src\\App.tsx")).toEqual(["src/main.ts"]);
    expect(dropLoadedSource(["src\\App.tsx", "src/main.ts"], "src/App.tsx")).toEqual(["src/main.ts"]);
  });

  it("is a no-op if the source is absent", () => {
    const sources = ["src/App.tsx"];
    expect(dropLoadedSource(sources, "src/Other.tsx")).toEqual(["src/App.tsx"]);
  });
});
