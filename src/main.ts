import { Plugin } from "obsidian";
import { mountObsidian } from "./app/obsidian/mount.ts";
import { loadRuntime } from "./app/runtime/runtime.ts";

export default class TockPlugin extends Plugin {
  override async onload(): Promise<void> {
    const runtime = await loadRuntime(this);
    this.register(() => {
      runtime.dispose();
    });
    mountObsidian(this, runtime.useCases, runtime.reminderActions);
  }
}
