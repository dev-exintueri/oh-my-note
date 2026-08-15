import { describe, expect, it } from "vitest";
import { parseUiSettings, writeUiSettings } from "../../src/shared/ui-settings";

describe("parseUiSettings", () => {
  it("reads theme and recents and keeps unknown keys", () => {
    const parsed = parseUiSettings({
      theme: "light",
      recents: { docs: ["a.md"], pages: ["/"] },
      split: 0.4,
    });
    expect(parsed.theme).toBe("light");
    expect(parsed.recents).toEqual({ docs: ["a.md"], pages: ["/"] });
    expect(parsed.extra).toEqual({ split: 0.4 });
  });

  it("ignores invalid theme", () => {
    expect(parseUiSettings({ theme: "neon" }).theme).toBeUndefined();
  });
});

describe("writeUiSettings", () => {
  it("patches theme without dropping unknown keys", () => {
    expect(writeUiSettings({ split: 0.4, theme: "dark" }, { theme: "system" })).toEqual({
      split: 0.4,
      theme: "system",
    });
  });
});
