import type { DocCard as DocCardModel } from "../../shared/types";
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
  onWikiClick?: (target: string, broken: boolean) => void;
}) {
  const files = props.cards.map((card) => card.relPath);
  return (
    <section className="doc-stack">
      {props.cards.map((card) => (
        <DocCard
          key={card.relPath}
          fileName={fileName(card.relPath)}
          relPath={card.relPath}
          sourceRel={sourceRelOf(card)}
          files={files}
          onWikiClick={props.onWikiClick}
        />
      ))}
    </section>
  );
}
