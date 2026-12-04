import type { Plugin } from "obsidian";
import type { UiContext } from "./context.ts";
import { revealSidebar } from "./sidebar-view.ts";
import { revealWeekView } from "./week-view.ts";

const REPORT_BLOCK = "```tock\nreport --today\n```\n";

/** No default hotkeys: Obsidian's guidelines leave those to the user. */
export function registerCommands(plugin: Plugin, ctx: UiContext): void {
  const { actions } = ctx;
  plugin.addCommand({
    id: "start",
    name: "Start activity…",
    callback: () => {
      actions.openStart();
    },
  });
  plugin.addCommand({
    id: "stop",
    name: "Stop the running activity",
    callback: () => void actions.stop(),
  });
  plugin.addCommand({
    id: "continue-last",
    name: "Continue the last activity",
    callback: () => void actions.continueLast(),
  });
  plugin.addCommand({
    id: "add-note",
    name: "Add a note to the running activity…",
    callback: () => void actions.addNote(),
  });
  plugin.addCommand({
    id: "add-tags",
    name: "Add tags to the running activity…",
    callback: () => void actions.addTags(),
  });
  plugin.addCommand({
    id: "open-sidebar",
    name: "Open the sidebar",
    callback: () => void revealSidebar(ctx.app),
  });
  plugin.addCommand({
    id: "open-calendar",
    name: "Open the calendar",
    callback: () => void revealWeekView(ctx.app),
  });
  plugin.addCommand({
    id: "insert-report-block",
    name: "Insert a report block",
    editorCallback: (editor) => {
      editor.replaceSelection(REPORT_BLOCK);
    },
  });
  plugin.addCommand({
    id: "refresh",
    name: "Reconnect to tock",
    callback: () => void actions.refresh(),
  });
}
