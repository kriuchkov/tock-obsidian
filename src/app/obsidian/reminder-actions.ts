import { Notice, type App } from "obsidian";
import {
  alertRef,
  occurrenceRef,
  type OccurrenceRef,
  type ReminderAlert,
  type ReminderOccurrence,
} from "../../core/models/reminder.ts";
import type { ReminderNotifier, ReminderResolver } from "../../core/ports/ports.ts";
import { startedMessage, withNotice } from "./messages.ts";
import { promptText } from "./text-prompt.ts";

/** What reminder rows and notices do. Failures become notices here. */
export class ReminderActions implements ReminderNotifier {
  readonly #app: App;
  readonly #reminders: ReminderResolver;

  constructor(app: App, reminders: ReminderResolver) {
    this.#app = app;
    this.#reminders = reminders;
  }

  start(occurrence: ReminderOccurrence): Promise<void> {
    return this.#start(occurrenceRef(occurrence));
  }

  done(occurrence: ReminderOccurrence): Promise<void> {
    return this.#done(occurrenceRef(occurrence));
  }

  snooze(occurrence: ReminderOccurrence): Promise<void> {
    return this.#snooze(occurrenceRef(occurrence));
  }

  notify(alert: ReminderAlert): void {
    // The notice stays until it is acted on or closed.
    const ref = alertRef(alert);
    const content = createFragment();
    const box = content.createDiv({ cls: "tock-alert" });
    box.createDiv({ cls: "tock-alert-title", text: alert.title });
    const detail = [alert.subtitle, alert.body].filter((part) => part !== "").join(" · ");
    if (detail !== "") {
      box.createDiv({ cls: "tock-alert-detail", text: detail });
    }
    const buttons = box.createDiv({ cls: "tock-alert-buttons" });
    const notice = new Notice(content, 0);
    const button = (text: string, run: () => Promise<void>, cta = false): void => {
      const el = buttons.createEl("button", { text, cls: cta ? "mod-cta" : "" });
      el.addEventListener("click", (event) => {
        // Clicking a notice closes it; the button decides that itself.
        event.stopPropagation();
        notice.hide();
        void run();
      });
    };
    button("Start", () => this.#start(ref), true);
    button("Snooze", () => this.#snooze(ref));
    button("Done", () => this.#done(ref));
  }

  #start(ref: OccurrenceRef): Promise<void> {
    const askProject = (): Promise<string | null> =>
      promptText(this.#app, {
        title: `Project for ${ref.title}`,
        placeholder: "Backend",
        submitText: "Start",
      });
    return withNotice(this.#reminders.start(ref, askProject), (started) =>
      started === null ? null : startedMessage(started),
    );
  }

  #done(ref: OccurrenceRef): Promise<void> {
    return withNotice(this.#reminders.done(ref.id, ref.day), () => `Done: ${ref.title}.`);
  }

  #snooze(ref: OccurrenceRef): Promise<void> {
    return withNotice(this.#reminders.snooze(ref.id, ref.day), () => `Snoozed ${ref.title}.`);
  }
}
