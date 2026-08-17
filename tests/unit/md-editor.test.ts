import { insertBracket } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { mdEditorExtensions } from "../../src/renderer/lib/md-editor-extensions";

describe("md editor close-brackets", () => {
  it("does not auto-close square brackets so wiki links stay incomplete until ]]", () => {
    const state = EditorState.create({ doc: "", extensions: mdEditorExtensions });
    expect(insertBracket(state, "[")).toBeNull();
  });
});
