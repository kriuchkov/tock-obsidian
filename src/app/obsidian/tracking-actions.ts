import type { ResultAsync } from "neverthrow";
import type { TockError } from "../../core/errors/errors.ts";
import { Menu, type App } from "obsidian";
import type { Activity, KeyedActivity } from "../../core/models/activity.ts";
import { parseTags } from "../../core/models/start-request.ts";
import type { StartForm } from "../../core/models/tracking.ts";
import type {
  ActivityResolver,
  SessionResolver,
  StartFormResolver,
  TickResolver,
} from "../../core/ports/ports.ts";
import { showError, startedMessage, stoppedMessage, withNotice } from "./messages.ts";
import { activityLabel } from "./render/format.ts";
import { StartActivityModal } from "./start-modal.ts";
import { promptText } from "./text-prompt.ts";

/** A change to an activity; null when nothing was running to change. */
type Change = ResultAsync<Activity | null, TockError>;

export interface TrackingActionsDeps {
  readonly app: App;
  readonly activities: ActivityResolver;
  readonly startForms: StartFormResolver;
  readonly session: SessionResolver;
  readonly time: TickResolver;
}

/** What commands, views and menus do. Failures become notices here. */
export class TrackingActions {
  readonly #app: App;
  readonly #activities: ActivityResolver;
  readonly #startForms: StartFormResolver;
  readonly #session: SessionResolver;
  readonly #time: TickResolver;

  constructor(deps: TrackingActionsDeps) {
    this.#app = deps.app;
    this.#activities = deps.activities;
    this.#startForms = deps.startForms;
    this.#session = deps.session;
    this.#time = deps.time;
  }

  openStart(form: StartForm = this.#startForms.forActiveNote()): void {
    new StartActivityModal({
      app: this.#app,
      activities: this.#activities,
      time: this.#time,
      form,
    }).open();
  }

  stop(): Promise<void> {
    return withNotice(this.#activities.stop(), (stopped) =>
      stoppedMessage(stopped, this.#time.now()),
    );
  }

  continueLast(): Promise<void> {
    return withNotice(
      this.#activities.continueLast(),
      (started) => `Continued ${activityLabel(started)}.`,
    );
  }

  continueActivity(activity: Activity): Promise<void> {
    return withNotice(this.#activities.startAgain(activity), startedMessage);
  }

  addNote(): Promise<void> {
    return this.#addNote("Add a note", (text) => this.#activities.addNote(text));
  }

  addTags(): Promise<void> {
    return this.#addTags("Add tags", (tags) => this.#activities.addTags(tags));
  }

  addNoteTo(activity: KeyedActivity): Promise<void> {
    return this.#addNote(`Add a note to ${activity.description}`, (text) =>
      this.#activities.noteOn(activity.key, text),
    );
  }

  addTagsTo(activity: KeyedActivity): Promise<void> {
    return this.#addTags(`Add tags to ${activity.description}`, (tags) =>
      this.#activities.tagOn(activity.key, tags),
    );
  }

  async refresh(): Promise<void> {
    // A reconnect, so a changed tock config is picked up too.
    const connection = await this.#session.reconnect();
    if (connection.status === "failed") {
      showError(connection.error);
    }
  }

  showMenu(event: MouseEvent): void {
    const menu = new Menu();
    this.#fillMenu(menu);
    menu.showAtMouseEvent(event);
  }

  async #addNote(title: string, add: (text: string) => Change): Promise<void> {
    const text = await promptText(this.#app, {
      title,
      placeholder: "What happened?",
      submitText: "Add",
    });
    if (text !== null) {
      await this.#change(() => add(text), "Added the note");
    }
  }

  async #addTags(title: string, add: (tags: readonly string[]) => Change): Promise<void> {
    const text = await promptText(this.#app, {
      title,
      placeholder: "#review api",
      submitText: "Add",
    });
    const tags = parseTags(text ?? "");
    if (tags.length > 0) {
      await this.#change(() => add(tags), "Added the tags");
    }
  }

  #change(change: () => Change, done: string): Promise<void> {
    return withNotice(change(), (updated) =>
      updated === null ? "Nothing is running." : `${done} to ${activityLabel(updated)}.`,
    );
  }

  #fillMenu(menu: Menu): void {
    const { connection, running } = this.#activities.state.get();
    const item = (title: string, icon: string, run: () => unknown): void => {
      menu.addItem((menuItem) =>
        menuItem
          .setTitle(title)
          .setIcon(icon)
          .onClick(() => {
            void run();
          }),
      );
    };
    if (connection.status === "failed") {
      item("Try again", "refresh-cw", () => this.refresh());
    } else if (running !== null) {
      item(`Stop ${running.description}`, "square", () => this.stop());
      item("Add a note…", "message-square-plus", () => this.addNote());
      item("Start another…", "play", () => {
        this.openStart();
      });
    } else {
      item("Start…", "play", () => {
        this.openStart();
      });
      item("Continue last activity", "rotate-ccw", () => this.continueLast());
    }
  }
}
