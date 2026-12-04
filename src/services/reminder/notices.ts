import type {
  ActivityResolver,
  Disposable,
  ReminderNotifier,
  ReminderResolver,
  SettingsResolver,
  TimeProvider,
} from "../../core/ports/ports.ts";

/** How often to ask tock which reminders are due; its grace period is 15 minutes. */
export const ALERT_POLL_MS = 60_000;

export interface ReminderNoticesDeps {
  readonly reminders: Pick<ReminderResolver, "due">;
  readonly tracker: Pick<ActivityResolver, "state">;
  readonly settings: Pick<SettingsResolver, "get">;
  readonly notifier: ReminderNotifier;
  readonly time: TimeProvider;
}

/** Shows due reminders each minute, and each time tock connects, so a fixed path doesn't wait. */
export class ReminderNotices implements Disposable {
  readonly #reminders: Pick<ReminderResolver, "due">;
  readonly #tracker: Pick<ActivityResolver, "state">;
  readonly #settings: Pick<SettingsResolver, "get">;
  readonly #notifier: ReminderNotifier;
  readonly #time: TimeProvider;
  #timer: Disposable | null = null;
  #unsubscribe: (() => void) | null = null;

  constructor(deps: ReminderNoticesDeps) {
    this.#reminders = deps.reminders;
    this.#tracker = deps.tracker;
    this.#settings = deps.settings;
    this.#notifier = deps.notifier;
    this.#time = deps.time;
  }

  start(): void {
    this.#timer = this.#time.every(ALERT_POLL_MS, () => void this.check());
    let connected = false;
    this.#unsubscribe = this.#tracker.state.subscribe(({ connection }) => {
      const now = connection.status === "connected";
      if (now && !connected) {
        void this.check();
      }
      connected = now;
    });
  }

  async check(): Promise<void> {
    // A tock that fails here fails for the status bar too, which says so.
    const alerts = await this.#reminders.due(this.#settings.get().reminderNotices).unwrapOr([]);
    for (const alert of alerts) {
      this.#notifier.notify(alert);
    }
  }

  dispose(): void {
    this.#unsubscribe?.();
    this.#timer?.dispose();
  }
}
