import { Notice, PluginSettingTab, Setting, type App, type Plugin } from "obsidian";
import {
  POLL_SECONDS,
  clampPollSeconds,
  noticeMode,
  refreshMode,
  type Settings,
} from "../../core/models/settings.ts";
import type { TrackerState } from "../../core/models/tracking.ts";
import type {
  ActivityResolver,
  ReminderResolver,
  SettingsResolver,
} from "../../core/ports/ports.ts";
import { describeError, NOT_FOUND } from "./messages.ts";

export interface SettingsTabDeps {
  readonly settings: SettingsResolver;
  readonly activities: ActivityResolver;
  readonly reminders: ReminderResolver;
}

export class TockSettingTab extends PluginSettingTab {
  readonly #deps: SettingsTabDeps;
  #unsubscribe: (() => void) | null = null;

  constructor(app: App, plugin: Plugin, deps: SettingsTabDeps) {
    super(app, plugin);
    this.#deps = deps;
  }

  override display(): void {
    // The imperative API: the declarative getSettingDefinitions() needs Obsidian 1.13.
    this.#render();
  }

  override hide(): void {
    this.#stopStatus();
    super.hide();
  }

  #render(): void {
    this.#stopStatus();
    this.containerEl.empty();
    const settings = this.#deps.settings.get();
    this.#renderConnection(settings);
    this.#renderRefresh(settings);
    this.#renderDisplay(settings);
    this.#renderReminders(settings);
  }

  #renderReminders(settings: Settings): void {
    const { containerEl } = this;
    new Setting(containerEl).setName("Reminders").setHeading();
    const supported = this.#deps.reminders.alertsSupported;
    const desc =
      supported === false
        ? "This tock can't say which reminders are due; update it to get notices here."
        : "A notice with Start, Snooze and Done when a reminder is due. The menu bar app shows its own banners.";
    new Setting(containerEl)
      .setName("Reminder notices")
      .setDesc(desc)
      .addDropdown((dropdown) =>
        dropdown
          .addOption("no-tray", "When the menu bar app isn't running")
          .addOption("always", "Always")
          .addOption("never", "Never")
          .setValue(settings.reminderNotices)
          .onChange(
            (value) => void this.#deps.settings.save({ reminderNotices: noticeMode(value) }),
          ),
      );
  }

  #renderConnection(settings: Settings): void {
    const { containerEl } = this;
    new Setting(containerEl)
      .setName("tock executable")
      .setDesc("The backend, data files and working hours come from your tock config.")
      .addText((text) =>
        text
          .setPlaceholder("/opt/homebrew/bin/tock")
          .setValue(settings.tockPath)
          .onChange((value) => void this.#deps.settings.save({ tockPath: value })),
      )
      .addButton((button) => button.setButtonText("Detect").onClick(() => void this.#detect()));

    const status = containerEl.createDiv({ cls: "tock-connection-status" });
    this.#unsubscribe = this.#deps.activities.state.subscribe((state) => {
      renderConnection(status, state);
    });
  }

  #renderRefresh(settings: Settings): void {
    new Setting(this.containerEl)
      .setName("Refresh")
      .setDesc("Pick up changes made in the terminal, the menu bar app or the MCP server.")
      .addDropdown((dropdown) =>
        dropdown
          .addOption("watch", "When tock's files change")
          .addOption("poll", "On a timer")
          .setValue(settings.refreshMode)
          .onChange(async (value) => {
            await this.#deps.settings.save({ refreshMode: refreshMode(value) });
            this.#render();
          }),
      );

    if (settings.refreshMode === "poll") {
      new Setting(this.containerEl).setName("Check every (seconds)").addText((text) => {
        text.inputEl.type = "number";
        text.inputEl.min = String(POLL_SECONDS.min);
        text.inputEl.max = String(POLL_SECONDS.max);
        text
          .setValue(String(settings.pollSeconds))
          .onChange(
            (value) => void this.#deps.settings.save({ pollSeconds: clampPollSeconds(value) }),
          );
      });
    }
  }

  #renderDisplay(settings: Settings): void {
    const { containerEl } = this;
    new Setting(containerEl)
      .setName("Show the running activity in the status bar")
      .setDesc("Click it to stop, start or continue.")
      .addToggle((toggle) =>
        toggle
          .setValue(settings.showStatusBar)
          .onChange((value) => void this.#deps.settings.save({ showStatusBar: value })),
      );

    new Setting(containerEl).setName("Notes").setHeading();
    new Setting(containerEl)
      .setName("Project property")
      .setDesc(
        "When the active note has this property, the start form uses its value as the project.",
      )
      .addText((text) =>
        text
          .setPlaceholder("tock-project")
          .setValue(settings.projectProperty)
          .onChange((value) => void this.#deps.settings.save({ projectProperty: value })),
      );
    new Setting(containerEl)
      .setName("Link the active note")
      .setDesc("The start form adds [[note]] to the activity notes unless you turn it off there.")
      .addToggle((toggle) =>
        toggle
          .setValue(settings.linkActiveNote)
          .onChange((value) => void this.#deps.settings.save({ linkActiveNote: value })),
      );
    new Setting(containerEl)
      .setName("Track tasks from the editor")
      .setDesc(
        "Open tasks get ▶, and tasks you tracked show their time. The task's block link in the activity notes ties them together.",
      )
      .addToggle((toggle) =>
        toggle
          .setValue(settings.taskButtons)
          .onChange((value) => void this.#deps.settings.save({ taskButtons: value })),
      );
  }

  #stopStatus(): void {
    this.#unsubscribe?.();
    this.#unsubscribe = null;
  }

  async #detect(): Promise<void> {
    const found = await this.#deps.settings.detectTock();
    if (found === null) {
      new Notice(`${NOT_FOUND}, or enter its path.`);
      return;
    }
    this.#render();
  }
}

function renderConnection(el: HTMLElement, state: TrackerState): void {
  const { connection } = state;
  el.toggleClass("is-failed", connection.status === "failed");
  switch (connection.status) {
    case "connecting":
      el.setText("Connecting…");
      return;
    case "failed":
      el.setText(describeError(connection.error));
      return;
    case "connected":
      el.setText(
        connection.info === null
          ? "Connected. This tock has no `tock config` yet, so changes are checked on a timer."
          : `tock ${connection.info.version} · ${connection.info.backend} · ${connection.info.dataPath}`,
      );
      return;
  }
}
