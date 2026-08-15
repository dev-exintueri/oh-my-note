import { describe, expect, it } from "vitest";
import type { DocCard } from "../../src/shared/types";
import {
  addUserOpened,
  forgetDocRel,
  mergeUserCards,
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

  it("merges only the active page's user-opened cards onto server cards", () => {
    const server: DocCard[] = [{ relPath: "src/Home.md", reasons: [{ type: "main", sourceRel: "src/Home.tsx" }] }];
    const page1 = mergeUserCards(server, ["notes/a.md"]);
    const page2 = mergeUserCards(server, ["notes/b.md"]);

    expect(page1.map((c) => c.relPath)).toEqual(["src/Home.md", "notes/a.md"]);
    expect(page2.map((c) => c.relPath)).toEqual(["src/Home.md", "notes/b.md"]);
    expect(page1.some((c) => c.relPath === "notes/b.md")).toBe(false);
  });
});

describe("forgetDocRel", () => {
  it("drops a deleted path from every page's cards and userOpened", () => {
    const pageCards = new Map<string, DocCard[]>([
      ["page-1", [{ relPath: "gone.md", reasons: [{ type: "user" }] }, { relPath: "keep.md", reasons: [{ type: "user" }] }]],
      ["page-2", [{ relPath: "gone.md", reasons: [{ type: "user" }] }]],
    ]);
    const pageUserOpened = new Map<string, string[]>([
      ["page-1", ["gone.md", "keep.md"]],
      ["page-2", ["gone.md"]],
    ]);

    forgetDocRel(pageCards, pageUserOpened, "gone.md");

    expect(pageCards.get("page-1")?.map((c) => c.relPath)).toEqual(["keep.md"]);
    expect(pageCards.get("page-2")).toEqual([]);
    expect(pageUserOpened.get("page-1")).toEqual(["keep.md"]);
    expect(pageUserOpened.get("page-2")).toEqual([]);
  });
});

describe("addUserOpened / removeUserOpened", () => {
  it("is idempotent and removable", () => {
    const once = addUserOpened([], "a.md");
    expect(addUserOpened(once, "a.md")).toEqual(["a.md"]);
    expect(removeUserOpened(once, "a.md")).toEqual([]);
  });
});
