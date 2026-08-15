import { describe, expect, it } from "vitest";
import { canArmCdpIdle, canEmitCdpSources } from "../../src/main/cdp-source-index";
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

  it("resolves map-relative ../ against the script URL when it stays in root", () => {
    expect(
      extractSourcesFromSourceMap(
        { sources: ["../src/Foo.tsx"] },
        "/app/frontend",
        "http://localhost:5173/assets/index.js"
      )
    ).toEqual(["src/Foo.tsx"]);
  });

  it("maps Vite-style /src paths to frontend-relative sources", () => {
    expect(
      extractSourcesFromSourceMap(
        { sources: ["/src/Foo.tsx"] },
        "/app/frontend",
        "http://localhost:5173/src/pages/Home.tsx"
      )
    ).toEqual(["src/Foo.tsx"]);
  });
});

describe("CDP idle emit policy", () => {
  it("does not arm idle on debugger enable or navigate", () => {
    expect(canArmCdpIdle("debugger-enable")).toBe(false);
    expect(canArmCdpIdle("did-navigate")).toBe(false);
  });

  it("arms idle after first scriptParsed or did-finish-load", () => {
    expect(canArmCdpIdle("script-parsed")).toBe(true);
    expect(canArmCdpIdle("did-finish-load")).toBe(true);
  });

  it("does not emit an empty list until load finished", () => {
    expect(canEmitCdpSources([], false)).toBe(false);
    expect(canEmitCdpSources([], true)).toBe(true);
    expect(canEmitCdpSources(["src/Foo.tsx"], false)).toBe(true);
  });
});
