import { EditorView, basicSetup } from "codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { EditorState } from "@codemirror/state";
import { useEffect, useRef } from "react";
import { wikiToHtml } from "../lib/wiki-html";

export type MdEditorMode = "source" | "preview" | "split";

export type MdEditorProps = {
  value: string;
  mode: MdEditorMode;
  files: string[];
  onChange(value: string): void;
  onWikiClick(target: string, broken: boolean): void;
};

export function MdEditor(props: MdEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(props.onChange);
  const valueRef = useRef(props.value);
  onChangeRef.current = props.onChange;
  valueRef.current = props.value;

  const showSource = props.mode === "source" || props.mode === "split";
  const showPreview = props.mode === "preview" || props.mode === "split";

  useEffect(() => {
    if (!showSource || !hostRef.current) return;

    const parent = hostRef.current;
    const state = EditorState.create({
      doc: valueRef.current,
      extensions: [
        basicSetup,
        markdown(),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
      ],
    });
    const view = new EditorView({ state, parent });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [showSource]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !showSource) return;
    const current = view.state.doc.toString();
    if (current === props.value) return;
    view.dispatch({
      changes: { from: 0, to: current.length, insert: props.value },
    });
  }, [props.value, showSource]);

  const html = showPreview ? wikiToHtml(props.value, props.files) : "";

  return (
    <div className={`md-editor md-editor--${props.mode}`} data-testid="md-editor">
      {showSource ? <div className="md-editor-source" ref={hostRef} data-testid="md-editor-source" /> : null}
      {showPreview ? (
        <div
          className="md-editor-preview"
          data-testid="md-editor-preview"
          dangerouslySetInnerHTML={{ __html: html }}
          onClick={(event) => {
            const el = (event.target as HTMLElement).closest("a[data-target]");
            if (!el) return;
            event.preventDefault();
            const target = el.getAttribute("data-target");
            if (!target) return;
            const broken = el.classList.contains("wiki-broken");
            props.onWikiClick(target, broken);
          }}
        />
      ) : null}
    </div>
  );
}
