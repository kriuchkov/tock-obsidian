import type { EditorView } from "@codemirror/view";
import type { Editor, TFile } from "obsidian";
import type { TaskLineGateway } from "../../../core/ports/ports.ts";

/** A task line in a CodeMirror view, as editor buttons see it. `lineNumber` is 1-based. */
export function editorViewTarget(
  view: EditorView,
  file: TFile,
  lineNumber: number,
): TaskLineGateway {
  return {
    notePath: file.path,
    text: view.state.doc.line(lineNumber).text,
    edit({ from, to, insert }) {
      const line = view.state.doc.line(lineNumber);
      view.dispatch({ changes: { from: line.from + from, to: line.from + to, insert } });
    },
  };
}

/** A task line through Obsidian's Editor, as commands and menus see it. `line` is 0-based. */
export function editorLineTarget(editor: Editor, file: TFile, line: number): TaskLineGateway {
  return {
    notePath: file.path,
    text: editor.getLine(line),
    edit({ from, to, insert }) {
      editor.replaceRange(insert, { line, ch: from }, { line, ch: to });
    },
  };
}
