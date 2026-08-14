import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("sample-frontend expected sources", () => {
  it("lists text sources per route without binary assets", () => {
    const path = join(process.cwd(), "fixtures", "expected-sources.json");
    const expected = JSON.parse(readFileSync(path, "utf8")) as Record<string, string[]>;

    expect(Object.keys(expected).sort()).toEqual(["/", "/lazy", "/settings"]);

    expect(expected["/"]).toEqual(
      expect.arrayContaining(["src/pages/Home.tsx", "src/shared/Hero.tsx"])
    );
    expect(expected["/"].some((s) => s.includes("logo.png"))).toBe(false);

    expect(expected["/settings"].some((s) => s.includes("Home.tsx"))).toBe(false);

    expect(expected["/lazy"]).toEqual(
      expect.arrayContaining(["src/pages/LazyPage.tsx"])
    );
  });
});
