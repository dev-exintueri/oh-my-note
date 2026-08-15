import { toPosix } from "./path-mirror";

export function dropLoadedSource(sources: string[], sourceRel: string): string[] {
  const p = toPosix(sourceRel);
  return sources.filter((src) => toPosix(src) !== p);
}
