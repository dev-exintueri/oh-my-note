import { describe, expect, it } from "vitest";
import { formatIgnore, parseExtText, parseIgnoreText } from "../../src/shared/settings-form";

describe("parseIgnoreText", () => {
  it("drops blank lines and trims", () => {
    expect(parseIgnoreText("  dist/**  \n\n*.map\n")).toEqual(["dist/**", "*.map"]);
  });
});

describe("formatIgnore", () => {
  it("joins with newlines", () => {
    expect(formatIgnore(["a", "b"])).toBe("a\nb");
  });
});

describe("parseExtText", () => {
  it("round-trips createExt lines", () => {
    expect(parseIgnoreText(".ts\n.tsx")).toEqual([".ts", ".tsx"]);
    expect(parseExtText(".ts\n tsx \n")).toEqual([".ts", ".tsx"]);
  });
});
