import {
  Modal,
  Notice,
  Setting,
  type App,
  type ButtonComponent,
  type DropdownComponent,
  type TextComponent,
} from "obsidian";
import { elapsedMs } from "../../core/models/activity.ts";
import { formatClockTime, type ClockTime } from "../../core/models/calendar.ts";
import { formatClock } from "../../core/models/duration.ts";
import type { NoteContext } from "../../core/models/notes.ts";
import { lastStopToday, type RecentWork } from "../../core/models/recent.ts";
import {
  validateStartDraft,
  type StartDraft,
  type StartDraftError,
} from "../../core/models/start-request.ts";
import type { RecentSnapshot, StartForm } from "../../core/models/tracking.ts";
import type { ActivityResolver, TickResolver } from "../../core/ports/ports.ts";
import { describeError, startedMessage } from "./messages.ts";
import { activityLabel } from "./render/format.ts";
import { ProjectSuggest } from "./project-suggest.ts";

export interface StartModalDeps {
  readonly app: App;
  readonly activities: ActivityResolver;
  readonly time: TickResolver;
  readonly form: StartForm;
}

type StartTime = "now" | "at" | "last-stop";

const DRAFT_ERRORS: Record<StartDraftError, string> = {
  "project-required": "Enter a project.",
  "description-required": "Enter a description.",
  "invalid-time": "Enter the start time as HH:MM.",
};

/** Starts a new activity from a form, or one of those worked on lately. */
export class StartActivityModal extends Modal {
  readonly #activities: ActivityResolver;
  readonly #time: TickResolver;
  readonly #note: NoteContext;

  #project: string;
  #description = "";
  #tags = "";
  #startTime: StartTime = "now";
  #at = "";
  #linkNote: boolean;
  #recent: RecentSnapshot | null = null;
  #lastStop: ClockTime | null = null;

  #descriptionInput: TextComponent | null = null;
  #startDropdown: DropdownComponent | null = null;
  #submitButton: ButtonComponent | null = null;
  #errorEl: HTMLElement | null = null;

  constructor(deps: StartModalDeps) {
    super(deps.app);
    const { note, linkNote, prefill } = deps.form;
    this.#activities = deps.activities;
    this.#time = deps.time;
    this.#note = note;
    this.#project = note.project ?? "";
    this.#description = prefill?.description ?? "";
    this.#tags = prefill?.tags ?? "";
    this.#linkNote = linkNote && note.link !== null;
  }

  override onOpen(): void {
    this.setTitle("Start activity");
    this.modalEl.addClass("tock-start-modal");
    this.#renderRunningHint();

    const form = this.contentEl.createEl("form");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void this.#submit();
    });
    this.#renderFields(form);
    this.#errorEl = form.createDiv({ cls: "tock-form-error", attr: { role: "alert" } });
    this.#renderButtons(form);

    void this.#loadRecent(this.contentEl.createDiv({ cls: "tock-recent" }));
    this.#descriptionInput?.inputEl.focus();
  }

  override onClose(): void {
    this.contentEl.empty();
  }

  #renderRunningHint(): void {
    const running = this.#activities.state.get().running;
    if (running === null) {
      return;
    }
    const elapsed = formatClock(elapsedMs(running, this.#time.now()));
    this.contentEl.createEl("p", {
      cls: "tock-start-hint",
      text: `Starting stops ${activityLabel(running)} (${elapsed}).`,
    });
  }

  #renderFields(form: HTMLElement): void {
    new Setting(form).setName("Project").addText((text) => {
      text.setPlaceholder("Backend").setValue(this.#project);
      text.onChange((value) => {
        this.#project = value;
      });
      new ProjectSuggest(
        this.app,
        text.inputEl,
        () => this.#recent?.projects ?? [],
        (project) => {
          this.#project = project;
        },
      );
    });

    new Setting(form).setName("Description").addText((text) => {
      this.#descriptionInput = text;
      text
        .setPlaceholder("What are you working on?")
        .setValue(this.#description)
        .onChange((value) => {
          this.#description = value;
        });
    });

    new Setting(form)
      .setName("Tags")
      .setDesc("Separate them with spaces or commas.")
      .addText((text) =>
        text
          .setPlaceholder("#api review")
          .setValue(this.#tags)
          .onChange((value) => {
            this.#tags = value;
          }),
      );

    this.#renderStartTime(form);

    const link = this.#note.link;
    if (link !== null) {
      new Setting(form).setName(`Add ${link} to the activity notes`).addToggle((toggle) =>
        toggle.setValue(this.#linkNote).onChange((value) => {
          this.#linkNote = value;
        }),
      );
    }
  }

  #renderStartTime(form: HTMLElement): void {
    let atInput: TextComponent | null = null;
    new Setting(form)
      .setName("Start")
      .addDropdown((dropdown) => {
        this.#startDropdown = dropdown;
        dropdown
          .addOption("now", "Now")
          .addOption("at", "At a time")
          .setValue(this.#startTime)
          .onChange((value) => {
            this.#startTime = value === "at" || value === "last-stop" ? value : "now";
            atInput?.setDisabled(this.#startTime !== "at");
          });
      })
      .addText((text) => {
        atInput = text;
        text
          .setPlaceholder("HH:MM")
          .setDisabled(true)
          .onChange((value) => {
            this.#at = value;
          });
      });
  }

  #renderButtons(form: HTMLElement): void {
    new Setting(form)
      .addButton((button) => {
        button.setButtonText("Cancel").onClick(() => {
          this.close();
        });
        button.buttonEl.type = "button";
      })
      .addButton((button) => {
        this.#submitButton = button;
        button.setButtonText("Start").setCta();
        button.buttonEl.type = "submit";
      });
  }

  async #loadRecent(container: HTMLElement): Promise<void> {
    const recent = await this.#activities.recent();
    // The form works without suggestions; a real problem shows up when starting.
    if (recent.isErr()) {
      return;
    }
    this.#recent = recent.value;
    this.#lastStop = lastStopToday(this.#recent.lastStoppedAt, this.#time.now());
    if (this.#lastStop !== null) {
      this.#startDropdown?.addOption(
        "last-stop",
        `When the last one stopped (${formatClockTime(this.#lastStop)})`,
      );
    }
    this.#renderRecent(container, this.#recent.work);
  }

  #renderRecent(container: HTMLElement, work: readonly RecentWork[]): void {
    if (work.length === 0) {
      return;
    }
    container.createDiv({ cls: "tock-recent-heading", text: "Or continue" });
    const list = container.createEl("ul", { cls: "tock-recent-list" });
    for (const item of work) {
      const button = list
        .createEl("li")
        .createEl("button", { cls: "tock-recent-item", attr: { type: "button" } });
      button.createSpan({ cls: "tock-recent-description", text: item.description });
      button.createSpan({ cls: "tock-recent-project", text: item.project });
      button.addEventListener("click", () => {
        void this.#start({
          project: item.project,
          description: item.description,
          tags: item.tags.join(" "),
          note: this.#noteValue(),
          at: this.#startAt(),
        });
      });
    }
  }

  #submit(): Promise<void> {
    return this.#start({
      project: this.#project,
      description: this.#description,
      tags: this.#tags,
      note: this.#noteValue(),
      at: this.#startAt(),
    });
  }

  async #start(draft: StartDraft): Promise<void> {
    const request = validateStartDraft(draft);
    if (request.isErr()) {
      this.#showError(request.error.map((error) => DRAFT_ERRORS[error]).join(" "));
      return;
    }
    this.#submitButton?.setDisabled(true);
    await this.#activities.start(request.value).match(
      (started) => {
        new Notice(startedMessage(started));
        this.close();
      },
      (error) => {
        this.#showError(describeError(error));
      },
    );
    this.#submitButton?.setDisabled(false);
  }

  #noteValue(): string {
    return this.#linkNote ? (this.#note.link ?? "") : "";
  }

  #startAt(): string | null {
    // Null starts now. A blank "at a time" stays blank, which the form refuses.
    switch (this.#startTime) {
      case "now":
        return null;
      case "at":
        return this.#at;
      case "last-stop":
        return this.#lastStop === null ? null : formatClockTime(this.#lastStop);
    }
  }

  #showError(message: string): void {
    this.#errorEl?.setText(message);
  }
}
