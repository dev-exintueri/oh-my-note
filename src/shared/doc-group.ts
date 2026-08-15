import { incoming, type DocGraph } from "./doc-graph";
import type { DocCard, DocReason } from "./types";

export type GroupInput = {
  previous: DocCard[];
  loadedSources: string[];
  mains: Map<string, string>;
  wikiHops: { fromRel: string; toRel: string }[];
};

function pushReason(map: Map<string, DocReason[]>, rel: string, reason: DocReason) {
  const list = map.get(rel) ?? [];
  list.push(reason);
  map.set(rel, list);
}

export function recomputeGroup(input: GroupInput): { cards: DocCard[]; closed: string[] } {
  const reasons = new Map<string, DocReason[]>();
  const order: string[] = [];
  const add = (rel: string, reason: DocReason) => {
    if (!reasons.has(rel)) order.push(rel);
    pushReason(reasons, rel, reason);
  };

  for (const src of input.loadedSources) {
    const main = input.mains.get(src);
    if (main) add(main, { type: "main", sourceRel: src });
  }
  for (const hop of input.wikiHops) add(hop.toRel, { type: "wiki-hop", fromRel: hop.fromRel, toRel: hop.toRel });

  const cards: DocCard[] = order.map((relPath) => ({
    relPath,
    reasons: reasons.get(relPath) ?? [],
    backlinks: [],
  }));
  const next = new Set(order);
  const closed = input.previous.map((c) => c.relPath).filter((p) => !next.has(p));
  return { cards, closed };
}

export function withBacklinks(cards: DocCard[], graph: DocGraph): DocCard[] {
  return cards.map((card) => ({ ...card, backlinks: incoming(graph, card.relPath) }));
}
