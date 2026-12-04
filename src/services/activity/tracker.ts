import { err, ok, okAsync, type Result, type ResultAsync } from "neverthrow";
import type { TockError } from "../../core/errors/errors.ts";
import { type Activity, isRunning } from "../../core/models/activity.ts";
import { addDays, formatDay } from "../../core/models/calendar.ts";
import { knownProjects, lastStoppedAt, recentWork } from "../../core/models/recent.ts";
import { startAgainRequest, type StartRequest } from "../../core/models/start-request.ts";
import type { TockInfo } from "../../core/models/tock-info.ts";
import type { RecentSnapshot, ReportFilter, TrackerState } from "../../core/models/tracking.ts";
import type { ActivityResolver, TimeProvider, TockGateway } from "../../core/ports/ports.ts";
import type { CommandRunner } from "../shared/command-runner.ts";
import { Store } from "../shared/store.ts";

export interface TrackerOptions {
  readonly gateway: TockGateway;
  readonly runner: CommandRunner;
  readonly time: TimeProvider;
}

const RECENT_DAYS = 14;
const RECENT_LIMIT = 8;

export class Tracker implements ActivityResolver {
  readonly state = new Store<TrackerState>({ connection: { status: "connecting" }, running: null });

  readonly #gateway: TockGateway;
  readonly #runner: CommandRunner;
  readonly #time: TimeProvider;
  #connecting: Promise<void> | null = null;
  readonly #reports = new Map<string, ResultAsync<readonly Activity[], TockError>>();

  constructor(options: TrackerOptions) {
    this.#gateway = options.gateway;
    this.#runner = options.runner;
    this.#time = options.time;
    // Subscribed before any view, so the cache is empty when views re-read.
    this.#runner.revision.subscribe(() => {
      this.#reports.clear();
    });
  }

  connect(): Promise<void> {
    this.#connecting ??= this.#connect().finally(() => {
      this.#connecting = null;
    });
    return this.#connecting;
  }

  refresh(): Promise<void> {
    if (this.state.get().connection.status !== "connected") {
      return this.connect();
    }
    return this.#runner
      .read(() => this.#gateway.running())
      .match(
        (running) => {
          this.#setRunning(running);
          this.#runner.changed();
        },
        (error) => {
          this.#fail(error);
        },
      );
  }

  start(request: StartRequest): ResultAsync<Activity, TockError> {
    return this.#runner
      .write(() => this.#gateway.start(request))
      .andTee((started) => {
        this.#setRunning(started);
      });
  }

  startAgain(activity: Activity): ResultAsync<Activity, TockError> {
    return this.start(startAgainRequest(activity));
  }

  stop(): ResultAsync<Activity | null, TockError> {
    return this.#runner
      .write(() => this.#ifRunning(() => this.#gateway.stop()))
      .andTee(() => {
        this.#setRunning(null);
      });
  }

  adopt(started: Activity): void {
    this.#setRunning(started);
  }

  continueLast(): ResultAsync<Activity, TockError> {
    return this.#runner
      .write(() => this.#gateway.continueLast())
      .andTee((started) => {
        this.#setRunning(started);
      });
  }

  addNote(text: string): ResultAsync<Activity | null, TockError> {
    return this.#changeRunning(() => this.#gateway.addNote(text, null));
  }

  addTags(tags: readonly string[]): ResultAsync<Activity | null, TockError> {
    return this.#changeRunning(() => this.#gateway.addTags(tags, null));
  }

  noteOn(key: string, text: string): ResultAsync<Activity, TockError> {
    return this.#changeKeyed(() => this.#gateway.addNote(text, key));
  }

  tagOn(key: string, tags: readonly string[]): ResultAsync<Activity, TockError> {
    return this.#changeKeyed(() => this.#gateway.addTags(tags, key));
  }

  report(filter: ReportFilter): ResultAsync<readonly Activity[], TockError> {
    // Views that show the same days share one report until the data changes; a failure isn't kept.
    const key = reportKey(filter);
    const cached = this.#reports.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const report: ResultAsync<readonly Activity[], TockError> = this.#runner
      .read(() => this.#gateway.report(filter))
      .orTee(() => {
        if (this.#reports.get(key) === report) {
          this.#reports.delete(key);
        }
      });
    this.#reports.set(key, report);
    return report;
  }

  recent(): ResultAsync<RecentSnapshot, TockError> {
    const today = this.#time.now();
    return this.report({
      from: addDays(today, -RECENT_DAYS),
      to: today,
      project: "",
      description: "",
    }).map((activities) => ({
      work: recentWork(activities, RECENT_LIMIT),
      projects: knownProjects(activities),
      lastStoppedAt: lastStoppedAt(activities),
    }));
  }

  notifyExternalChange(): void {
    if (!this.#runner.isQuiet()) {
      void this.refresh();
    }
  }

  #changeRunning(
    change: () => ResultAsync<Activity, TockError>,
  ): ResultAsync<Activity | null, TockError> {
    return this.#runner
      .write(() => this.#ifRunning(change))
      .andTee((updated) => {
        if (updated !== null) {
          this.#setRunning(updated);
        }
      });
  }

  #ifRunning(
    change: () => ResultAsync<Activity, TockError>,
  ): ResultAsync<Activity | null, TockError> {
    // tock would pick the last activity when nothing runs; null says nothing ran instead.
    return this.#gateway
      .running()
      .andThen((running): ResultAsync<Activity | null, TockError> =>
        running === null ? okAsync(null) : change(),
      );
  }

  #changeKeyed(change: () => ResultAsync<Activity, TockError>): ResultAsync<Activity, TockError> {
    return this.#runner.write(change).andTee((updated) => {
      if (isRunning(updated)) {
        this.#setRunning(updated);
      }
    });
  }

  #connect(): Promise<void> {
    this.state.update((current) => ({ ...current, connection: { status: "connecting" } }));
    return this.#runner
      .read(() => this.#readInfo())
      .andThen((info) =>
        this.#runner.read(() => this.#gateway.running()).map((running) => ({ info, running })),
      )
      .match(
        ({ info, running }) => {
          this.state.set({ connection: { status: "connected", info }, running });
          this.#runner.changed();
        },
        (error) => {
          this.#fail(error);
        },
      );
  }

  #readInfo(): ResultAsync<TockInfo | null, TockError> {
    return this.#gateway
      .info()
      .orElse((error): Result<TockInfo | null, TockError> =>
        error.kind === "unsupported" ? ok(null) : err(error),
      );
  }

  #setRunning(running: Activity | null): void {
    this.state.update((current) => ({ ...current, running }));
  }

  #fail(error: TockError): void {
    this.state.set({ connection: { status: "failed", error }, running: null });
  }
}

/** tock reports whole days, so filters that name the same days are the same report. */
function reportKey(filter: ReportFilter): string {
  const day = (date: Date | null): string => (date === null ? "*" : formatDay(date));
  return JSON.stringify([day(filter.from), day(filter.to), filter.project, filter.description]);
}
