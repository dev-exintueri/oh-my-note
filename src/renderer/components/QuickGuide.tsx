import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { GuideItem } from "../../shared/quick-guide";

export function QuickGuide(props: {
  open: boolean;
  items: GuideItem[];
  query: string;
  onQuery: (value: string) => void;
  onClose: () => void;
  onPick: (item: GuideItem) => void;
}): JSX.Element | null {
  const inputRef = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!props.open) return;
    setActive(0);
    inputRef.current?.focus();
  }, [props.open]);

  useEffect(() => {
    setActive(0);
  }, [props.items]);

  if (!props.open) return null;

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      props.onClose();
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const item = props.items[active];
      if (item) props.onPick(item);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((current) => Math.min(current + 1, Math.max(props.items.length - 1, 0)));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((current) => Math.max(current - 1, 0));
    }
  }

  return (
    <div className="quick-guide" data-testid="quick-guide" onKeyDown={onKeyDown}>
      <input
        ref={inputRef}
        data-testid="quick-guide-input"
        value={props.query}
        onChange={(event) => props.onQuery(event.target.value)}
        placeholder="Search files, recents, and commands"
      />
      <ul>
        {props.items.map((item, index) => (
          <li key={item.id}>
            <button
              type="button"
              data-testid="quick-guide-item"
              data-kind={item.kind}
              data-active={index === active ? "true" : "false"}
              onMouseEnter={() => setActive(index)}
              onClick={() => props.onPick(item)}
            >
              <span className="quick-guide-kind">{item.kind}</span>
              <span className="quick-guide-label">{item.label}</span>
              {item.detail ? <span className="quick-guide-detail">{item.detail}</span> : null}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
