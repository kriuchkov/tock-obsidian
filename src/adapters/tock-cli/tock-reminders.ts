import type { ResultAsync } from "neverthrow";
import type { TockError } from "../../core/errors/errors.ts";
import type { ReminderGateway } from "../../core/ports/ports.ts";
import type { Activity } from "../../core/models/activity.ts";
import type {
  ReminderAlert,
  ReminderOccurrence,
  ReminderPeriod,
} from "../../core/models/reminder.ts";
import * as json from "./tock-json.ts";
import { TockProcess, type TockProcessOptions } from "./tock-process.ts";

/** ReminderGateway over the tock binary: `tock remind <command> --json`. */
export class TockReminders implements ReminderGateway {
  readonly #tock: TockProcess;

  constructor(options: TockProcessOptions) {
    this.#tock = new TockProcess(options);
  }

  list(period: ReminderPeriod): ResultAsync<ReminderOccurrence[], TockError> {
    return this.#tock.run(
      "remind list",
      period === "default" ? [] : [`--${period}`],
      json.reminderList,
    );
  }

  done(id: number, day: string): ResultAsync<ReminderOccurrence, TockError> {
    return this.#tock.run("remind done", occurrenceArgs(id, day), json.reminderOccurrence);
  }

  start(id: number, day: string, project: string | null): ResultAsync<Activity, TockError> {
    const args = occurrenceArgs(id, day);
    return this.#tock.run(
      "remind start",
      project === null ? args : [`--project=${project}`, ...args],
      json.activity,
    );
  }

  snooze(id: number, day: string): ResultAsync<ReminderOccurrence, TockError> {
    return this.#tock.run("remind snooze", occurrenceArgs(id, day), json.reminderOccurrence);
  }

  alerts(): ResultAsync<ReminderAlert[], TockError> {
    return this.#tock.run("remind alerts", [], json.reminderAlerts);
  }

  trayRunning(): ResultAsync<boolean, TockError> {
    return this.#tock.run("tray status", [], json.trayStatus).map((status) => status.running);
  }
}

function occurrenceArgs(id: number, day: string): string[] {
  return [`--date=${day}`, String(id)];
}
