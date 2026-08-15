import { describe, expect, it } from "vitest";
import type { DocCard } from "../../src/shared/types";
import {
  addUserOpened,
  forgetDocRel,
  removeUserOpened,
  setUserOpenedForPage,
  userOpenedForPage,
} from "../../src/shared/page-user-opened";

describe("per-page userOpened", () => {
  it("keeps user-opened lists scoped to each page id", () => {
    let byPage: Record<string, string[]> = {};
    byPage = setUserOpenedForPage(byPage, "page-1", addUserOpened([], "notes/a.md"));
    byPage = setUserOpenedForPage(byPage, "page-2", addUserOpened([], "notes/b.md"));

    expect(userOpenedForPage(byPage, "page-1")).toEqual(["notes/a.md"]);
    expect(userOpenedForPage(byPage, "page-2")).toEqual(["notes/b.md"]);
    expect(userOpenedForPage(byPage, "page-3")).toEqual([]);
  });
});

describe("forgetDocRel", () => {
  it("drops a deleted path from every page's cards", () => {
    const pageCards = new Map<string, DocCard[]>([
      [
        "page-1",
        [
          { relPath: "gone.md", reasons: [{ type: "user" }], backlinks: [] },
          { relPath: "keep.md", reasons: [{ type: "user" }], backlinks: [] },
        ],
      ],
      ["page-2", [{ relPath: "gone.md", reasons: [{ type: "user" }], backlinks: [] }]],
    ]);

    forgetDocRel(pageCards, "gone.md");

    expect(pageCards.get("page-1")?.map((c) => c.relPath)).toEqual(["keep.md"]);
    expect(pageCards.get("page-2")).toEqual([]);
  });
});

describe("addUserOpened / removeUserOpened", () => {
  it("is idempotent and removable", () => {
    const once = addUserOpened([], "a.md");
    expect(addUserOpened(once, "a.md")).toEqual(["a.md"]);
    expect(removeUserOpened(once, "a.md")).toEqual([]);
  });
});
