import type { Extension } from "@codemirror/state";
import type { Plugin } from "obsidian";
import { registerCodeBlocks } from "./code-block.ts";
import { registerCommands } from "./commands.ts";
import type { UiContext, UseCases } from "./context.ts";
import { TaskActions } from "./editor/task-actions.ts";
import { taskButtons } from "./editor/task-buttons.ts";
import { registerTaskCommands } from "./editor/task-commands.ts";
import { showError } from "./messages.ts";
import type { ReminderActions } from "./reminder-actions.ts";
import { TockSettingTab } from "./settings-tab.ts";
import { SIDEBAR_VIEW, TockSidebarView, revealSidebar } from "./sidebar-view.ts";
import { StatusBar } from "./status-bar.ts";
import { TrackingActions } from "./tracking-actions.ts";
import { TockWeekView, WEEK_VIEW, revealWeekView } from "./week-view.ts";

export function mountObsidian(
  plugin: Plugin,
  useCases: UseCases,
  reminderActions: ReminderActions,
): void {
  const { app } = plugin;
  const actions = new TrackingActions({ app, ...useCases });
  const ctx: UiContext = { ...useCases, app, actions, reminderActions };

  const statusBar = mountStatusBar(plugin, ctx);
  mountViews(plugin, ctx);
  registerCommands(plugin, ctx);
  const showTaskButtons = mountTasks(plugin, ctx);
  plugin.addSettingTab(new TockSettingTab(app, plugin, ctx));

  plugin.register(
    ctx.settings.onChange((current, previous) => {
      if (current.showStatusBar !== previous.showStatusBar) {
        statusBar.setVisible(current.showStatusBar);
      }
      if (current.taskButtons !== previous.taskButtons) {
        showTaskButtons(current.taskButtons);
      }
    }),
  );

  app.workspace.onLayoutReady(async () => {
    const connection = await ctx.session.start();
    if (connection.status === "failed") {
      showError(connection.error);
    }
  });
}

function mountStatusBar(plugin: Plugin, ctx: UiContext): StatusBar {
  const statusBar = new StatusBar(plugin.addStatusBarItem(), ctx.time, (event) => {
    ctx.actions.showMenu(event);
  });
  statusBar.setVisible(ctx.settings.get().showStatusBar);
  plugin.register(
    ctx.activities.state.subscribe((state) => {
      statusBar.render(state);
    }),
  );
  plugin.register(
    ctx.time.subscribe(() => {
      statusBar.tick();
    }),
  );
  return statusBar;
}

function mountViews(plugin: Plugin, ctx: UiContext): void {
  plugin.registerView(SIDEBAR_VIEW, (leaf) => new TockSidebarView(leaf, ctx));
  plugin.registerView(WEEK_VIEW, (leaf) => new TockWeekView(leaf, ctx));
  plugin.addRibbonIcon("timer", "Open Tock", () => void revealSidebar(ctx.app));
  plugin.addRibbonIcon(
    "calendar-clock",
    "Open the Tock calendar",
    () => void revealWeekView(ctx.app),
  );
  registerCodeBlocks(plugin, ctx);
}

function mountTasks(plugin: Plugin, ctx: UiContext): (visible: boolean) => void {
  const actions = new TaskActions({ tasks: ctx.tasks, actions: ctx.actions, time: ctx.time });
  const buttons = taskButtons({
    tasks: ctx.tasks,
    actions,
    activities: ctx.activities,
    time: ctx.time,
  });
  registerTaskCommands(plugin, ctx.tasks, actions);
  // Registered once; filled or emptied when the setting changes.
  const extensions: Extension[] = [];
  plugin.registerEditorExtension(extensions);
  const show = (visible: boolean): void => {
    extensions.length = 0;
    if (visible) {
      extensions.push(buttons);
    }
    ctx.app.workspace.updateOptions();
  };
  show(ctx.settings.get().taskButtons);
  return show;
}
