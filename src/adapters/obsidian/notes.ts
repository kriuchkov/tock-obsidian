import { TFile, type App } from "obsidian";
import type { NotesRepository } from "../../core/ports/ports.ts";

export class ObsidianNotes implements NotesRepository {
  readonly #app: App;

  constructor(app: App) {
    this.#app = app;
  }

  activeNote(): string | null {
    const file = this.#app.workspace.getActiveFile();
    return file?.extension === "md" ? file.path : null;
  }

  linktext(path: string): string {
    // A path that isn't a file in the vault yet is named by itself, without ".md".
    const file = this.#file(path);
    return file === null
      ? path.replace(/\.md$/, "")
      : this.#app.metadataCache.fileToLinktext(file, "");
  }

  property(path: string, key: string): unknown {
    const file = this.#file(path);
    return file === null
      ? undefined
      : this.#app.metadataCache.getFileCache(file)?.frontmatter?.[key];
  }

  #file(path: string): TFile | null {
    const file = this.#app.vault.getAbstractFileByPath(path);
    return file instanceof TFile ? file : null;
  }
}
