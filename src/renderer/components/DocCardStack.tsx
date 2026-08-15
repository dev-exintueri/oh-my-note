import { useEffect, useRef, type MutableRefObject } from "react";
import type { DocCard as DocCardModel } from "../../shared/types";
import { activeCardId } from "../../shared/active-card";
import { DocCard } from "./DocCard";

function fileName(relPath: string): string {
  return relPath.split("/").pop() ?? relPath;
}

function sourceRelOf(card: DocCardModel): string | undefined {
  const main = card.reasons.find((reason) => reason.type === "main");
  return main?.type === "main" ? main.sourceRel : undefined;
}

export function DocCardStack(props: {
  cards: DocCardModel[];
  reloadTokens?: Record<string, number>;
  discardPendingWritesRef?: MutableRefObject<boolean>;
  onActiveChange?: (id: string | null) => void;
  onDirtyChange?: (relPath: string, dirty: boolean) => void;
  onWikiClick?: (target: string, broken: boolean) => void;
  onBacklink?: (rel: string) => void;
  onDocsNavigate?: (rel: string) => void;
  scrollToRel?: string | null;
  onScrolled?: () => void;
}) {
  const files = props.cards.map((card) => card.relPath);
  const rootRef = useRef<HTMLElement | null>(null);
  const ratiosRef = useRef(new Map<string, number>());
  const cardRefs = useRef(new Map<string, HTMLElement>());

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const ratios = ratiosRef.current;
    ratios.clear();
    if (props.cards.length === 0) {
      props.onActiveChange?.(null);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.cardId;
          if (!id) continue;
          ratios.set(id, entry.intersectionRatio);
        }
        const next = activeCardId(
          [...ratios.entries()].map(([id, ratio]) => ({ id, ratio }))
        );
        props.onActiveChange?.(next);
      },
      { root, threshold: [0, 0.25, 0.5, 0.75, 1] }
    );
    for (const el of cardRefs.current.values()) observer.observe(el);
    return () => observer.disconnect();
  }, [props.cards, props.onActiveChange]);

  useEffect(() => {
    if (!props.scrollToRel) return;
    const el = cardRefs.current.get(props.scrollToRel);
    el?.scrollIntoView({ block: "start", behavior: "instant" });
    props.onScrolled?.();
  }, [props.scrollToRel, props.onScrolled]);

  return (
    <section className="doc-stack" ref={rootRef}>
      {props.cards.map((card) => (
        <div
          key={card.relPath}
          data-card-id={card.relPath}
          ref={(node) => {
            if (node) cardRefs.current.set(card.relPath, node);
            else cardRefs.current.delete(card.relPath);
          }}
        >
          <DocCard
            fileName={fileName(card.relPath)}
            relPath={card.relPath}
            sourceRel={sourceRelOf(card)}
            files={files}
            backlinks={card.backlinks}
            reloadToken={props.reloadTokens?.[card.relPath] ?? 0}
            discardPendingWritesRef={props.discardPendingWritesRef}
            onDirtyChange={(dirty) => props.onDirtyChange?.(card.relPath, dirty)}
            onWikiClick={props.onWikiClick}
            onBacklink={(rel) => (props.onBacklink ?? props.onDocsNavigate)?.(rel)}
          />
        </div>
      ))}
    </section>
  );
}
