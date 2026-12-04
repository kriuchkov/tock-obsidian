import type { Editor, MarkdownFileInfo, MarkdownView, Menu, Plugin, TFile } from "obsidian";
import type { TaskLineView } from "../../../core/models/tasks.ts";
import type { TaskLineGateway, TaskResolver } from "../../../core/ports/ports.ts";
import type { TaskActions } from "./task-actions.ts";
import { editorLineTarget } from "./task-targets.ts";

/** The task under the cursor, and where it is. */
interface CursorTask {
  readonly view: TaskLineView;
  readonly file: TFile;
  readonly line: number;
}

function cursorTask(
  tasks: TaskResolver,
  editor: Editor,
  info: MarkdownView | MarkdownFileInfo,
): CursorTask | null {
  const { file } = info;
  const line = editor.getCursor().line;
  const view = tasks.inspect(editor.getLine(line));
  return file === null || view === null ? null : { view, file, line };
}

/** Commands and editor menu items for the task under the cursor. */
export function registerTaskCommands(
  plugin: Plugin,
  tasks: TaskResolver,
  actions: TaskActions,
): void {
  plugin.addCommand({
    id: "toggle-task",
    name: "Start or stop the task on this line",
    editorCheckCallback: (checking, editor, info) => {
      const found = cursorTask(tasks, editor, info);
      if (found !== null && !checking) {
        void actions.toggle(editorLineTarget(editor, found.file, found.line));
      }
      return found !== null;
    },
  });
  plugin.addCommand({
    id: "link-task",
    name: "Link the task on this line to the running activity",
    editorCheckCallback: (checking, editor, info) => {
      const found = cursorTask(tasks, editor, info);
      const available = found?.view.canLink === true;
      if (found !== null && available && !checking) {
        void actions.linkToRunning(editorLineTarget(editor, found.file, found.line));
      }
      return available;
    },
  });
  plugin.registerEvent(
    plugin.app.workspace.on("editor-menu", (menu, editor, info) => {
      const found = cursorTask(tasks, editor, info);
      if (found !== null) {
        fillMenu(menu, actions, editor, found);
      }
    }),
  );
}

function fillMenu(
  menu: Menu,
  actions: TaskActions,
  editor: Editor,
  { view, file, line }: CursorTask,
): void {
  const target = (): TaskLineGateway => editorLineTarget(editor, file, line);
  const running = view.controls.button === "stop";
  menu.addItem((item) =>
    item
      .setSection("tock")
      .setTitle(running ? "Stop tracking this task" : "Track this task")
      .setIcon(running ? "square" : "play")
      .onClick(() => void actions.toggle(target())),
  );
  if (view.canLink) {
    menu.addItem((item) =>
      item
        .setSection("tock")
        .setTitle("Link this task to the running activity")
        .setIcon("link")
        .onClick(() => void actions.linkToRunning(target())),
    );
  }
}
