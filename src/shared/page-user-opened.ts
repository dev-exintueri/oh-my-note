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

export function mergeUserCards(serverCards: DocCard[], userOpened: string[]): DocCard[] {
  const byPath = new Map(serverCards.map((card) => [card.relPath, card]));
  for (const rel of userOpened) {
    const existing = byPath.get(rel);
    if (existing) {
      if (!existing.reasons.some((reason) => reason.type === "user")) {
        byPath.set(rel, { ...existing, reasons: [...existing.reasons, { type: "user" }] });
      }
    } else {
      byPath.set(rel, { relPath: rel, reasons: [{ type: "user" }] });
    }
  }
  const order = [...serverCards.map((c) => c.relPath)];
  for (const rel of userOpened) {
    if (!order.includes(rel)) order.push(rel);
  }
  return order.map((rel) => byPath.get(rel)!);
}

/** Drop a deleted vault path from every page's cards and userOpened maps (mutates). */
export function forgetDocRel(
  pageCards: Map<string, DocCard[]>,
  pageUserOpened: Map<string, string[]>,
  relPath: string
): void {
  const p = toPosix(relPath);
  for (const [pageId, cards] of pageCards) {
    pageCards.set(
      pageId,
      cards.filter((card) => toPosix(card.relPath) !== p)
    );
  }
  for (const [pageId, opened] of pageUserOpened) {
    pageUserOpened.set(pageId, removeUserOpened(opened, p));
  }
}
