// tests/unit/rejected-mains.test.ts
import { describe, expect, it } from "vitest";
import {
  addRejected,
  missingMainSources,
  removeRejected
} from "../../src/shared/rejected-mains";

describe("rejected mains", () => {
  it("adds uniquely and removes by posix path", () => {
    const a = addRejected([], "src\\App.css");
    expect(a).toEqual(["src/App.css"]);
    expect(addRejected(a, "src/App.css")).toEqual(["src/App.css"]);
    expect(removeRejected(a, "src/App.css")).toEqual([]);
  });

  it("lists loaded sources that are not rejected and have no main", () => {
    expect(
      missingMainSources(
        ["src/Home.tsx", "src/App.css", "src/x.ts"],
        ["src/App.css"],
        new Set(["src/x.ts"])
      )
    ).toEqual(["src/Home.tsx"]);
  });
});
