import { markdown } from "@codemirror/lang-markdown";
import { EditorState, Prec, type Extension } from "@codemirror/state";
import { basicSetup } from "codemirror";

export const mdEditorExtensions: Extension[] = [
  basicSetup,
  markdown(),
  Prec.high(
    EditorState.languageData.of(() => [
      { closeBrackets: { brackets: ["(", "{", "'", '"'] } },
    ])
  ),
];
