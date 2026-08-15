export type SourcesEvent = {
  pageId: string;
  sources: string[];
  cards: unknown[];
};

export type MissingMainsEvent = {
  pageId: string;
  missing: string[];
};

export function isActivePageEvent(pageId: string, activeId: string | null): boolean {
  return activeId != null && pageId === activeId;
}

export function updatePendingMains(
  pending: Map<string, string[]>,
  pageId: string,
  missing: string[]
): Map<string, string[]> {
  const next = new Map(pending);
  if (missing.length === 0) next.delete(pageId);
  else next.set(pageId, missing);
  return next;
}

export function dismissMissingForPage(
  pending: Map<string, string[]>,
  closedId: string
): { pending: Map<string, string[]>; dismissed: boolean } {
  const dismissed = pending.has(closedId);
  const next = new Map(pending);
  next.delete(closedId);
  return { pending: next, dismissed };
}
