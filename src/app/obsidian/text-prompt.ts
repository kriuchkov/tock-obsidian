import { Modal, Setting, type App } from "obsidian";

export interface TextPromptOptions {
  readonly title: string;
  readonly placeholder: string;
  readonly submitText: string;
}

/** Asks for one line of text. Resolves to the trimmed text, or null when cancelled or empty. */
export function promptText(app: App, options: TextPromptOptions): Promise<string | null> {
  return new Promise((resolve) => {
    new TextPromptModal(app, options, resolve).open();
  });
}

class TextPromptModal extends Modal {
  readonly #options: TextPromptOptions;
  readonly #resolve: (value: string | null) => void;
  #value = "";
  #submitted = false;

  constructor(app: App, options: TextPromptOptions, resolve: (value: string | null) => void) {
    super(app);
    this.#options = options;
    this.#resolve = resolve;
  }

  override onOpen(): void {
    this.setTitle(this.#options.title);
    const form = this.contentEl.createEl("form");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      this.#submitted = true;
      this.close();
    });
    new Setting(form).addText((text) => {
      text.setPlaceholder(this.#options.placeholder).onChange((value) => {
        this.#value = value;
      });
      text.inputEl.addClass("tock-prompt-input");
      window.setTimeout(() => {
        text.inputEl.focus();
      }, 0);
    });
    new Setting(form).addButton((button) => {
      button.setButtonText(this.#options.submitText).setCta();
      button.buttonEl.type = "submit";
    });
  }

  override onClose(): void {
    this.contentEl.empty();
    const value = this.#value.trim();
    this.#resolve(this.#submitted && value !== "" ? value : null);
  }
}
