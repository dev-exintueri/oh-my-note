// src/shared/rejected-mains.ts
import { toPosix } from "./path-mirror";

export function addRejected(list: string[], sourceRel: string): string[] {
  const p = toPosix(sourceRel);
  return list.includes(p) ? list : [...list, p];
}

export function removeRejected(list: string[], sourceRel: string): string[] {
  const p = toPosix(sourceRel);
  return list.filter((x) => x !== p);
}

export function missingMainSources(
  loaded: string[],
  rejected: string[],
  knownMains: Set<string>
): string[] {
  const rej = new Set(rejected.map(toPosix));
  const known = new Set([...knownMains].map(toPosix));
  return loaded.map(toPosix).filter((s) => !rej.has(s) && !known.has(s));
}
