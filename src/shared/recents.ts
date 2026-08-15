export type Recents = { docs: string[]; pages: string[] };

export const RECENTS_LIMIT = 20;

export function emptyRecents(): Recents {
  return { docs: [], pages: [] };
}

function asStringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export function parseRecents(raw: unknown): Recents {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return emptyRecents();
  const rec = raw as Record<string, unknown>;
  return { docs: asStringList(rec.docs), pages: asStringList(rec.pages) };
}

export function addRecent(list: string[], value: string, limit = RECENTS_LIMIT): string[] {
  return [value, ...list.filter((item) => item !== value)].slice(0, limit);
}

export function addRecentDoc(recents: Recents, relPath: string): Recents {
  return { ...recents, docs: addRecent(recents.docs, relPath) };
}

export function addRecentPage(recents: Recents, path: string): Recents {
  return { ...recents, pages: addRecent(recents.pages, path) };
}
