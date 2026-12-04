import type { Plugin } from "obsidian";
import type { Settings } from "../../core/models/settings.ts";
import type { SettingsRepository } from "../../core/ports/ports.ts";

export class PluginDataStorage implements SettingsRepository {
  readonly #plugin: Plugin;

  constructor(plugin: Plugin) {
    this.#plugin = plugin;
  }

  load(): Promise<unknown> {
    return this.#plugin.loadData() as Promise<unknown>;
  }

  save(settings: Settings): Promise<void> {
    return this.#plugin.saveData(settings);
  }
}
