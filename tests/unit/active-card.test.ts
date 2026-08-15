import { describe, expect, it } from "vitest";
import { activeCardId } from "../../src/shared/active-card";

describe("activeCardId", () => {
  it("returns null for an empty list", () => {
    expect(activeCardId([])).toBeNull();
  });

  it("returns the id with the highest intersection ratio", () => {
    expect(
      activeCardId([
        { id: "a.md", ratio: 0.2 },
        { id: "b.md", ratio: 0.9 },
        { id: "c.md", ratio: 0.4 },
      ])
    ).toBe("b.md");
  });

  it("does not mutate the input array", () => {
    const ratios = [
      { id: "a.md", ratio: 0.1 },
      { id: "b.md", ratio: 0.5 },
    ];
    activeCardId(ratios);
    expect(ratios.map((r) => r.id)).toEqual(["a.md", "b.md"]);
  });
});
