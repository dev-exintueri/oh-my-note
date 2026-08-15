import { toPosix } from "./path-mirror";
import type { DocCard } from "./types";

export function addUserOpened(list: string[], relPath: string): string[] {
  const p = toPosix(relPath);
  return list.includes(p) ? list : [...list, p];
}

export function removeUserOpened(list: string[], relPath: string): string[] {
  const p = toPosix(relPath);
  return list.filter((x) => x !== p);
}

export function userOpenedForPage(byPage: Record<string, string[]>, pageId: string): string[] {
  return byPage[pageId] ?? [];
}

export function setUserOpenedForPage(
  byPage: Record<string, string[]>,
  pageId: string,
  list: string[]
): Record<string, string[]> {
  return { ...byPage, [pageId]: list };
}

/** Drop a deleted vault path from every page's cards (mutates). */
export function forgetDocRel(pageCards: Map<string, DocCard[]>, relPath: string): void {
  const p = toPosix(relPath);
  for (const [pageId, cards] of pageCards) {
    pageCards.set(
      pageId,
      cards.filter((card) => toPosix(card.relPath) !== p)
    );
  }
}
