import { describe, expect, it } from "vitest";
import {
  dismissMissingForPage,
  isActivePageEvent,
  updatePendingMains
} from "../../src/shared/page-events";

describe("isActivePageEvent", () => {
  it("applies events only for the active tab", () => {
    expect(isActivePageEvent("page-1", "page-1")).toBe(true);
    expect(isActivePageEvent("page-2", "page-1")).toBe(false);
    expect(isActivePageEvent("page-1", null)).toBe(false);
  });
});

describe("pending mains per page", () => {
  it("stores missing mains per page without clearing another tab", () => {
    let pending = new Map<string, string[]>();
    pending = updatePendingMains(pending, "page-1", ["src/A.tsx"]);
    pending = updatePendingMains(pending, "page-2", ["src/B.tsx"]);
    pending = updatePendingMains(pending, "page-2", []);
    expect(pending.get("page-1")).toEqual(["src/A.tsx"]);
    expect(pending.has("page-2")).toBe(false);
  });

  it("dismisses the dialog when the page that opened it is closed", () => {
    const pending = new Map([["page-1", ["src/A.tsx"]], ["page-2", ["src/B.tsx"]]]);
    const result = dismissMissingForPage(pending, "page-1");
    expect(result.dismissed).toBe(true);
    expect(result.pending.has("page-1")).toBe(false);
    expect(result.pending.get("page-2")).toEqual(["src/B.tsx"]);
  });
});
