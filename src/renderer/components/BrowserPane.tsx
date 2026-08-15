import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { browserViewBounds } from "../../shared/browser-bounds";

export function BrowserPane(props: {
  path: string;
  onPathChange: (path: string) => void;
  error: string | null;
  overlayOpen?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState(props.path);

  useEffect(() => {
    setDraft(props.path);
  }, [props.path]);

  useEffect(() => {
    const el = hostRef.current;
    if (typeof window.api?.browser?.setBounds !== "function") return;
    const send = (): void => {
      const r = el?.getBoundingClientRect();
      window.api.browser.setBounds(
        browserViewBounds(r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null, props.overlayOpen === true)
      );
    };
    send();
    if (!el) return;
    const ro = new ResizeObserver(send);
    ro.observe(el);
    window.addEventListener("resize", send);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", send);
      window.api.browser.setBounds(browserViewBounds(null, true));
    };
  }, [props.overlayOpen]);

  function commit(): void {
    if (draft !== props.path) props.onPathChange(draft);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
    }
  }

  return (
    <section className="browser-pane">
      <input
        className="path-input"
        data-testid="path-input"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={onKeyDown}
      />
      {props.error ? (
        <p className="page-error" data-testid="page-error">
          {props.error}
        </p>
      ) : null}
      <div
        ref={hostRef}
        className="browser-placeholder"
        data-testid="browser-host"
        data-hidden={props.overlayOpen ? "true" : undefined}
      />
    </section>
  );
}
