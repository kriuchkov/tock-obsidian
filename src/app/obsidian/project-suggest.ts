import { AbstractInputSuggest, type App } from "obsidian";

/** Suggests tock projects used lately while typing in the project field. */
export class ProjectSuggest extends AbstractInputSuggest<string> {
  readonly #projects: () => readonly string[];
  readonly #picked: (project: string) => void;

  constructor(
    app: App,
    input: HTMLInputElement,
    projects: () => readonly string[],
    picked: (project: string) => void,
  ) {
    super(app, input);
    this.#projects = projects;
    this.#picked = picked;
  }

  protected override getSuggestions(query: string): string[] {
    const needle = query.trim().toLowerCase();
    return this.#projects().filter((project) => project.toLowerCase().includes(needle));
  }

  override renderSuggestion(project: string, el: HTMLElement): void {
    el.setText(project);
  }

  override selectSuggestion(project: string): void {
    this.setValue(project);
    this.#picked(project);
    this.close();
  }
}
