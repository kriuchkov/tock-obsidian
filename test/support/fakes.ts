import { err, ok, ResultAsync, type Result } from "neverthrow";
import { tockError, type TockError } from "../../src/core/errors/errors.ts";
import type { Activity } from "../../src/core/models/activity.ts";
import { formatDay } from "../../src/core/models/calendar.ts";
import type {
  ReminderAlert,
  ReminderOccurrence,
  ReminderPeriod,
} from "../../src/core/models/reminder.ts";
import type { StartRequest } from "../../src/core/models/start-request.ts";
import type { LineEdit } from "../../src/core/models/tasks.ts";
import type { TockInfo } from "../../src/core/models/tock-info.ts";
import type { ReportFilter } from "../../src/core/models/tracking.ts";
import type {
  Disposable,
  ReminderGateway,
  TaskLineGateway,
  TimeProvider,
  TockGateway,
} from "../../src/core/ports/ports.ts";
import { activity, at, occurrence, sampleInfo } from "./builders.ts";

// Hand-written doubles only where a test is about behavior across calls: tock's log that a start
// changes and a later read sees, timers a test moves by hand, and a line that edits apply to.
// Every other port is a mockOf mock.

function answer<T>(result: Result<T, TockError>): ResultAsync<T, TockError> {
  return new ResultAsync(Promise.resolve(result));
}

/**
 * tock's log in memory: one running activity, the logged ones, and each call recorded. Once
 * `failure` is set, every call gives it.
 */
export class FakeGateway implements TockGateway {
  readonly calls: string[] = [];
  running_: Activity | null = null;
  info_: Result<TockInfo, TockError> = ok(sampleInfo);
  activities_: Activity[] = [];
  failure: TockError | null = null;
  readonly #time: TimeProvider;

  constructor(time: TimeProvider) {
    this.#time = time;
  }

  info(): ResultAsync<TockInfo, TockError> {
    return this.#answer("info", () => this.info_);
  }

  running(): ResultAsync<Activity | null, TockError> {
    return this.#answer("running", () => ok(this.running_));
  }

  report(filter: ReportFilter): ResultAsync<Activity[], TockError> {
    const day = (date: Date | null): string => (date === null ? "*" : formatDay(date));
    return this.#answer(`report ${day(filter.from)}..${day(filter.to)}`, () =>
      ok(this.activities_),
    );
  }

  addNote(text: string, key: string | null): ResultAsync<Activity, TockError> {
    return this.#answer(`note ${key === null ? "" : `${key} `}${text}`, () =>
      this.#change(key, (target) => ({
        ...target,
        notes: target.notes === "" ? text : `${target.notes}\n${text}`,
      })),
    );
  }

  addTags(tags: readonly string[], key: string | null): ResultAsync<Activity, TockError> {
    return this.#answer(`tag ${key === null ? "" : `${key} `}${tags.join(" ")}`, () =>
      this.#change(key, (target) => ({ ...target, tags: [...new Set([...target.tags, ...tags])] })),
    );
  }

  start(request: StartRequest): ResultAsync<Activity, TockError> {
    return this.#answer(`start ${request.project}/${request.description}`, () => {
      this.running_ = activity({
        project: request.project,
        description: request.description,
        tags: request.tags,
        notes: request.note,
        start: this.#time.now(),
      });
      return ok(this.running_);
    });
  }

  stop(): ResultAsync<Activity, TockError> {
    return this.#answer("stop", () => {
      if (this.running_ === null) {
        return err(tockError("failed", "no active activity"));
      }
      const stopped = { ...this.running_, end: this.#time.now() };
      this.running_ = null;
      return ok(stopped);
    });
  }

  continueLast(): ResultAsync<Activity, TockError> {
    return this.#answer("continue", () => {
      this.running_ = activity({ start: this.#time.now() });
      return ok(this.running_);
    });
  }

  #change(key: string | null, change: (target: Activity) => Activity): Result<Activity, TockError> {
    if (key !== null) {
      const index = this.activities_.findIndex((logged) => logged.key === key);
      const target = this.activities_[index];
      if (target === undefined) {
        return err(tockError("failed", `no activity ${key}`));
      }
      const changed = change(target);
      this.activities_[index] = changed;
      return ok(changed);
    }
    if (this.running_ === null) {
      return err(tockError("failed", "the fake only changes a running activity"));
    }
    this.running_ = change(this.running_);
    return ok(this.running_);
  }

  #answer<T>(call: string, result: () => Result<T, TockError>): ResultAsync<T, TockError> {
    this.calls.push(call);
    return answer(this.failure === null ? result() : err(this.failure));
  }
}

/** tock's reminders in memory. Starting one starts its activity on the given log, as tock does. */
export class FakeReminderGateway implements ReminderGateway {
  readonly calls: string[] = [];
  occurrences: ReminderOccurrence[] = [];
  alerts_: Result<ReminderAlert[], TockError> = ok([]);
  tray: Result<boolean, TockError> = ok(false);
  readonly #log: FakeGateway;

  constructor(log: FakeGateway) {
    this.#log = log;
  }

  list(period: ReminderPeriod): ResultAsync<ReminderOccurrence[], TockError> {
    this.calls.push(`list ${period}`);
    return answer(ok(this.occurrences));
  }

  done(id: number, day: string): ResultAsync<ReminderOccurrence, TockError> {
    this.calls.push(`done ${String(id)} ${day}`);
    return answer(ok(occurrence({ id, status: "done" })));
  }

  start(id: number, day: string, project: string | null): ResultAsync<Activity, TockError> {
    this.calls.push(`start ${String(id)} ${day}${project === null ? "" : ` ${project}`}`);
    return this.#log.start({
      project: project ?? "Meetings",
      description: "Standup",
      tags: [],
      note: "",
      at: null,
    });
  }

  snooze(id: number, day: string): ResultAsync<ReminderOccurrence, TockError> {
    this.calls.push(`snooze ${String(id)} ${day}`);
    return answer(ok(occurrence({ id, status: "snoozed" })));
  }

  alerts(): ResultAsync<ReminderAlert[], TockError> {
    this.calls.push("alerts");
    return answer(this.alerts_);
  }

  trayRunning(): ResultAsync<boolean, TockError> {
    this.calls.push("tray");
    return answer(this.tray);
  }
}

/**
 * Time that moves only when a test says so, and timers that run only when a test does: `fire` runs
 * the pending one-off tasks.
 */
export class FakeTime implements TimeProvider {
  #now: Date;
  readonly timers: { ms: number; task: () => void; disposed: boolean }[] = [];
  readonly delayed: { ms: number; task: () => void; disposed: boolean }[] = [];

  constructor(now: Date = at("2026-12-02T12:00:00")) {
    this.#now = now;
  }

  now(): Date {
    return new Date(this.#now);
  }

  advance(ms: number): void {
    this.#now = new Date(this.#now.getTime() + ms);
  }

  every(ms: number, task: () => void): Disposable {
    return this.#track(this.timers, ms, task);
  }

  after(ms: number, task: () => void): Disposable {
    return this.#track(this.delayed, ms, task);
  }

  active(): typeof this.timers {
    return this.timers.filter((entry) => !entry.disposed);
  }

  pending(): typeof this.delayed {
    return this.delayed.filter((entry) => !entry.disposed);
  }

  fire(): void {
    for (const entry of this.pending()) {
      entry.disposed = true;
      entry.task();
    }
  }

  #track(list: typeof this.timers, ms: number, task: () => void): Disposable {
    const entry = { ms, task, disposed: false };
    list.push(entry);
    return {
      dispose: () => {
        entry.disposed = true;
      },
    };
  }
}

/** A task line held in memory; edits apply to it as the editor would. */
export class FakeTaskLine implements TaskLineGateway {
  readonly notePath: string;
  text: string;

  constructor(notePath: string, text: string) {
    this.notePath = notePath;
    this.text = text;
  }

  edit({ from, to, insert }: LineEdit): void {
    this.text = this.text.slice(0, from) + insert + this.text.slice(to);
  }
}
