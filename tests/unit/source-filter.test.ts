import { describe, expect, it } from "vitest";
import { isProjectSource } from "../../src/shared/source-filter";

describe("isProjectSource", () => {
  it("keeps tsx and css", () => {
    expect(isProjectSource("src/App.tsx", [])).toBe(true);
    expect(isProjectSource("src/App.css", [])).toBe(true);
  });

  it("drops node_modules, images, fonts, wasm, and map files", () => {
    expect(isProjectSource("node_modules/react/index.js", [])).toBe(false);
    expect(isProjectSource("src/logo.png", [])).toBe(false);
    expect(isProjectSource("src/font.woff2", [])).toBe(false);
    expect(isProjectSource("src/mod.wasm", [])).toBe(false);
    expect(isProjectSource("src/App.js.map", [])).toBe(false);
  });

  it("honors extra ignore globs", () => {
    expect(isProjectSource("src/App.test.tsx", ["**/*.test.*"])).toBe(false);
  });
});
