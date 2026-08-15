import { useEffect, useRef, useState, type KeyboardEvent } from "react";

export function BrowserPane(props: {
  path: string;
  onPathChange: (path: string) => void;
  error: string | null;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState(props.path);

  useEffect(() => {
    setDraft(props.path);
  }, [props.path]);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof window.api?.browser?.setBounds !== "function") return;
    const send = (): void => {
      const r = el.getBoundingClientRect();
      window.api.browser.setBounds({
        x: Math.round(r.x),
        y: Math.round(r.y),
        width: Math.round(r.width),
        height: Math.round(r.height),
      });
    };
    send();
    const ro = new ResizeObserver(send);
    ro.observe(el);
    window.addEventListener("resize", send);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", send);
    };
  }, []);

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
      {props.error ? <p data-testid="page-error">{props.error}</p> : null}
      <div ref={hostRef} className="browser-placeholder" data-testid="browser-placeholder" />
    </section>
  );
}
