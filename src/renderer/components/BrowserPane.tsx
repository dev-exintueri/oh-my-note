import { useEffect, useRef } from "react";

export function BrowserPane(props: {
  path: string;
  onPathChange: (path: string) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);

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

  return (
    <section className="browser-pane">
      <input
        className="path-input"
        data-testid="path-input"
        value={props.path}
        onChange={(event) => props.onPathChange(event.target.value)}
      />
      <div ref={hostRef} className="browser-placeholder" data-testid="browser-placeholder" />
    </section>
  );
}
