import { err, ok, okAsync, ResultAsync, type Result } from "neverthrow";
import type { TockError } from "../../core/errors/errors.ts";
import type { Activity } from "../../core/models/activity.ts";
import {
  occurrenceDay,
  type OccurrenceRef,
  type ReminderAlert,
  type ReminderOccurrence,
  type ReminderPeriod,
} from "../../core/models/reminder.ts";
import type { NoticeMode } from "../../core/models/settings.ts";
import type {
  ActivityResolver,
  ReminderGateway,
  ReminderResolver,
  TimeProvider,
} from "../../core/ports/ports.ts";
import type { CommandRunner } from "../shared/command-runner.ts";

export interface RemindersOptions {
  readonly gateway: ReminderGateway;
  readonly runner: CommandRunner;
  readonly tracker: Pick<ActivityResolver, "adopt">;
  readonly time: TimeProvider;
}

/** How long a shown alert is remembered; tock's grace period is far shorter. */
const SHOWN_FOR_MS = 24 * 60 * 60 * 1000;

export class Reminders implements ReminderResolver {
  readonly #gateway: ReminderGateway;
  readonly #runner: CommandRunner;
  readonly #tracker: Pick<ActivityResolver, "adopt">;
  readonly #time: TimeProvider;
  readonly #shown = new Map<string, number>();
  #alertsSupported: boolean | null = null;

  constructor(options: RemindersOptions) {
    this.#gateway = options.gateway;
    this.#runner = options.runner;
    this.#tracker = options.tracker;
    this.#time = options.time;
  }

  get alertsSupported(): boolean | null {
    return this.#alertsSupported;
  }

  list(period: ReminderPeriod): ResultAsync<ReminderOccurrence[], TockError> {
    return this.#runner.read(() => this.#gateway.list(period));
  }

  done(id: number, day: string): ResultAsync<ReminderOccurrence, TockError> {
    return this.#runner.write(() => this.#gateway.done(id, day));
  }

  snooze(id: number, day: string): ResultAsync<ReminderOccurrence, TockError> {
    return this.#runner.write(() => this.#gateway.snooze(id, day));
  }

  start(
    occurrence: OccurrenceRef,
    askProject: () => Promise<string | null>,
  ): ResultAsync<Activity | null, TockError> {
    return this.#projectFor(occurrence, askProject).andThen(
      (project): ResultAsync<Activity | null, TockError> => {
        if (project === undefined) {
          return okAsync(null);
        }
        return this.#runner
          .write(() => this.#gateway.start(occurrence.id, occurrence.day, project))
          .andTee((started) => {
            this.#tracker.adopt(started);
          });
      },
    );
  }

  due(mode: NoticeMode): ResultAsync<ReminderAlert[], TockError> {
    if (mode === "never" || this.#alertsSupported === false) {
      return okAsync([]);
    }
    const deferred = mode === "no-tray" ? this.#trayRunning() : okAsync(false);
    return deferred.andThen((tray): ResultAsync<ReminderAlert[], TockError> =>
      tray ? okAsync([]) : this.#alerts(),
    );
  }

  #alerts(): ResultAsync<ReminderAlert[], TockError> {
    return this.#runner
      .read(() => this.#gateway.alerts())
      .map((alerts) => {
        this.#alertsSupported = true;
        return this.#fresh(alerts);
      })
      .orElse((error): Result<ReminderAlert[], TockError> => {
        if (error.kind !== "unsupported") {
          return err(error);
        }
        this.#alertsSupported = false;
        return ok([]);
      });
  }

  #fresh(alerts: readonly ReminderAlert[]): ReminderAlert[] {
    const now = this.#time.now().getTime();
    for (const [key, shownAt] of this.#shown) {
      if (now - shownAt > SHOWN_FOR_MS) {
        this.#shown.delete(key);
      }
    }
    const fresh = alerts.filter((alert) => !this.#shown.has(alert.key));
    for (const alert of fresh) {
      this.#shown.set(alert.key, now);
    }
    return fresh;
  }

  #projectFor(
    occurrence: OccurrenceRef,
    askProject: () => Promise<string | null>,
  ): ResultAsync<string | null | undefined, TockError> {
    // Null uses the reminder's own project; a name is what the user gave for one that has none;
    // undefined is no answer. An alert doesn't say, so the list is asked.
    const known =
      occurrence.project === null
        ? this.list("default").map(
            (listed) =>
              listed.find(
                (item) => item.id === occurrence.id && occurrenceDay(item) === occurrence.day,
              )?.project ?? null,
          )
        : okAsync(occurrence.project);
    return known.andThen((project): ResultAsync<string | null | undefined, TockError> => {
      if (project !== "") {
        return okAsync(null);
      }
      return ResultAsync.fromSafePromise(askProject()).map((given) => {
        const name = given?.trim() ?? "";
        return name === "" ? undefined : name;
      });
    });
  }

  #trayRunning(): ResultAsync<boolean, never> {
    // A tock without `tray status`, or off macOS, has no menu bar app to defer to.
    return this.#runner.read(() => this.#gateway.trayRunning()).orElse(() => ok(false));
  }
}
