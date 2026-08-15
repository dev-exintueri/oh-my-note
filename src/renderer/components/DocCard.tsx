import { useEffect, useRef, useState } from "react";
import { ensureSourceFrontmatter } from "../../shared/main-doc";
import { MdEditor, type MdEditorMode } from "./MdEditor";

const MODE_CYCLE: MdEditorMode[] = ["source", "preview", "split"];
const WRITE_DEBOUNCE_MS = 400;

export function DocCard(props: {
  fileName: string;
  relPath?: string;
  sourceRel?: string;
  files?: string[];
  onWikiClick?: (target: string, broken: boolean) => void;
}) {
  const [mode, setMode] = useState<MdEditorMode>("source");
  const [value, setValue] = useState("");
  const writeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const files = props.files ?? [];

  useEffect(() => {
    if (!props.relPath || typeof window.api?.docs?.read !== "function") return;
    let cancelled = false;
    void window.api.docs.read(props.relPath).then((content) => {
      if (cancelled) return;
      if (typeof content === "string") setValue(content);
    });
    return () => {
      cancelled = true;
    };
  }, [props.relPath]);

  useEffect(() => {
    return () => {
      if (writeTimer.current) clearTimeout(writeTimer.current);
    };
  }, []);

  function scheduleWrite(next: string): void {
    if (!props.relPath || typeof window.api?.docs?.write !== "function") return;
    if (writeTimer.current) clearTimeout(writeTimer.current);
    writeTimer.current = setTimeout(() => {
      const toSave =
        props.sourceRel != null
          ? ensureSourceFrontmatter(next, props.sourceRel)
          : next;
      void window.api.docs.write(props.relPath!, toSave);
    }, WRITE_DEBOUNCE_MS);
  }

  function cycleMode(): void {
    setMode((current) => {
      const i = MODE_CYCLE.indexOf(current);
      return MODE_CYCLE[(i + 1) % MODE_CYCLE.length];
    });
  }

  return (
    <article className="doc-card" data-testid="doc-card">
      <header data-testid="doc-card-header">
        <span>{props.fileName}</span>
        <button
          type="button"
          data-testid="doc-card-mode"
          onClick={cycleMode}
          aria-label={`Editor mode: ${mode}`}
        >
          {mode}
        </button>
      </header>
      <MdEditor
        value={value}
        mode={mode}
        files={files}
        onChange={(next) => {
          setValue(next);
          scheduleWrite(next);
        }}
        onWikiClick={(target, broken) => {
          props.onWikiClick?.(target, broken);
        }}
      />
    </article>
  );
}
