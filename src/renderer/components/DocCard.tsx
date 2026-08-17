import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { ensureSourceFrontmatter } from "../../shared/main-doc";
import { createDebouncedWrite, runUnmountWrite } from "../lib/debounced-doc-write";
import { MdEditor, type MdEditorMode } from "./MdEditor";

const MODE_CYCLE: MdEditorMode[] = ["source", "preview", "split"];
const WRITE_DEBOUNCE_MS = 400;

export function DocCard(props: {
  fileName: string;
  relPath?: string;
  sourceRel?: string;
  files?: string[];
  backlinks?: string[];
  reloadToken?: number;
  discardPendingWritesRef?: MutableRefObject<boolean>;
  onDirtyChange?: (dirty: boolean) => void;
  onWikiClick?: (target: string, broken: boolean) => void;
  onBacklink?: (rel: string) => void;
}) {
  const [mode, setMode] = useState<MdEditorMode>("source");
  const [value, setValue] = useState("");
  const [synced, setSynced] = useState("");
  const files = props.files ?? [];
  const backlinks = props.backlinks ?? [];
  const dirty = value !== synced;

  const relPathRef = useRef(props.relPath);
  const sourceRelRef = useRef(props.sourceRel);
  const onDirtyChangeRef = useRef(props.onDirtyChange);
  const discardPendingWritesRef = props.discardPendingWritesRef;
  relPathRef.current = props.relPath;
  sourceRelRef.current = props.sourceRel;
  onDirtyChangeRef.current = props.onDirtyChange;

  const debouncedWrite = useRef(
    createDebouncedWrite({
      delayMs: WRITE_DEBOUNCE_MS,
      write: (content) => {
        const relPath = relPathRef.current;
        if (!relPath || typeof window.api?.docs?.write !== "function") return;
        const toSave =
          sourceRelRef.current != null
            ? ensureSourceFrontmatter(content, sourceRelRef.current)
            : content;
        void window.api.docs.write(relPath, toSave);
        setSynced(content);
      },
    })
  ).current;

  useEffect(() => {
    onDirtyChangeRef.current?.(dirty);
  }, [dirty]);

  useEffect(() => {
    // Import/reload: discard pending local writes so they cannot overwrite disk.
    debouncedWrite.cancel();
    if (!props.relPath || typeof window.api?.docs?.read !== "function") return;
    let cancelled = false;
    void window.api.docs.read(props.relPath).then((content) => {
      if (cancelled) return;
      if (typeof content === "string") {
        debouncedWrite.cancel();
        setValue(content);
        setSynced(content);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [props.relPath, props.reloadToken, debouncedWrite]);

  useEffect(() => {
    return () => {
      runUnmountWrite(debouncedWrite, discardPendingWritesRef?.current === true);
    };
  }, [debouncedWrite, discardPendingWritesRef]);

  function cycleMode(): void {
    setMode((current) => {
      const i = MODE_CYCLE.indexOf(current);
      return MODE_CYCLE[(i + 1) % MODE_CYCLE.length];
    });
  }

  return (
    <article
      className="doc-card"
      data-testid="doc-card"
      data-rel-path={props.relPath}
      data-source-rel={props.sourceRel ?? ""}
    >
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
          const relPath = props.relPath;
          if (!relPath) return;
          const toApply =
            props.sourceRel != null ? ensureSourceFrontmatter(next, props.sourceRel) : next;
          if (typeof window.api?.docs?.write === "function") {
            debouncedWrite.schedule(next);
          }
          if (typeof window.api?.docs?.apply === "function") {
            void window.api.docs.apply(relPath, toApply);
          }
        }}
        onWikiClick={(target, broken) => {
          props.onWikiClick?.(target, broken);
        }}
      />
      {backlinks.length > 0 ? (
        <ul className="doc-backlinks" data-testid="doc-backlinks">
          {backlinks.map((rel) => (
            <li key={rel}>
              <button
                type="button"
                data-testid="doc-backlink"
                data-rel={rel}
                onClick={() => props.onBacklink?.(rel)}
              >
                {rel}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}
