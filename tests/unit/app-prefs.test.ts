import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readPrefs, writePrefs } from "../../src/main/app-prefs";

describe("app prefs", () => {
  it("defaults to dark and round-trips theme", () => {
    const dir = mkdtempSync(join(tmpdir(), "omn-prefs-"));
    expect(readPrefs(dir)).toEqual({ theme: "dark" });
    writePrefs(dir, { theme: "system" });
    expect(readPrefs(dir)).toEqual({ theme: "system" });
    expect(JSON.parse(readFileSync(join(dir, "preferences.json"), "utf8"))).toEqual({
      theme: "system",
    });
  });

  it("falls back to dark when the file is junk", () => {
    const dir = mkdtempSync(join(tmpdir(), "omn-prefs-"));
    writePrefs(dir, { theme: "light" });
    const { writeFileSync } = require("node:fs") as typeof import("node:fs");
    writeFileSync(join(dir, "preferences.json"), "{", "utf8");
    expect(readPrefs(dir)).toEqual({ theme: "dark" });
  });
});
