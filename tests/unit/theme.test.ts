import { describe, expect, it } from "vitest";
import { isThemePref, resolveTheme } from "../../src/shared/theme";

describe("isThemePref", () => {
  it("accepts dark, light, system", () => {
    expect(isThemePref("dark")).toBe(true);
    expect(isThemePref("light")).toBe(true);
    expect(isThemePref("system")).toBe(true);
    expect(isThemePref("Dark Modern")).toBe(false);
    expect(isThemePref(null)).toBe(false);
  });
});

describe("resolveTheme", () => {
  it("returns dark or light as-is", () => {
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
  });

  it("maps system to the OS preference", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });
});
