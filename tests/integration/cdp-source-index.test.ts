import { describe, expect, it } from "vitest";
import { extractSourcesFromSourceMap } from "../../src/shared/sourcemap-paths";

describe("extractSourcesFromSourceMap", () => {
  it("maps file:// and webpack sources under frontend root", () => {
    const root = "/app/frontend";
    expect(
      extractSourcesFromSourceMap(
        { sources: ["file:///app/frontend/src/pages/Home.tsx", "webpack://lib/index.js"] },
        root
      )
    ).toEqual(["src/pages/Home.tsx"]);
  });
});
