import { errAsync, okAsync, type ResultAsync } from "neverthrow";
import { tockError, type TockError } from "../../core/errors/errors.ts";
import type { TockGateway } from "../../core/ports/ports.ts";
import { latestRunning, type Activity } from "../../core/models/activity.ts";
import { formatClockTime, formatDay } from "../../core/models/calendar.ts";
import type { StartRequest } from "../../core/models/start-request.ts";
import type { TockInfo } from "../../core/models/tock-info.ts";
import type { ReportFilter } from "../../core/models/tracking.ts";
import * as json from "./tock-json.ts";
import { TockProcess, type TockProcessOptions } from "./tock-process.ts";

/** TockGateway over the tock binary: each call is one `tock <command> --json` process. */
export class TockCli implements TockGateway {
  readonly #tock: TockProcess;

  constructor(options: TockProcessOptions) {
    this.#tock = new TockProcess(options);
  }

  info(): ResultAsync<TockInfo, TockError> {
    return this.#tock.run("config", [], json.tockInfo);
  }

  running(): ResultAsync<Activity | null, TockError> {
    return this.#tock.run("current", [], json.activityList).map(latestRunning);
  }

  report(filter: ReportFilter): ResultAsync<Activity[], TockError> {
    return this.#tock.run("report", reportArgs(filter), json.activityList);
  }

  start(request: StartRequest): ResultAsync<Activity, TockError> {
    const started = this.#tock.run("start", startArgs(request), json.activity);
    if (request.at !== null || (request.note === "" && request.tags.length === 0)) {
      return started;
    }
    return started.andThen(() => this.#restoreLostFields(request));
  }

  stop(): ResultAsync<Activity, TockError> {
    return this.#tock.run("stop", [], json.activity);
  }

  continueLast(): ResultAsync<Activity, TockError> {
    return this.#tock.run("continue", [], json.activity);
  }

  addNote(text: string, key: string | null): ResultAsync<Activity, TockError> {
    // After `--`, so text that starts with "-" stays text; tock tells a key from text by its shape.
    return this.#tock.run("note", ["--", ...keyArg(key), text], json.activity);
  }

  addTags(tags: readonly string[], key: string | null): ResultAsync<Activity, TockError> {
    return this.#tock.run("tag", ["--", ...keyArg(key), ...tags], json.activity);
  }

  #restoreLostFields(request: StartRequest): ResultAsync<Activity, TockError> {
    // tock up to 2.x on the file backend drops the notes and tags of a `start` without `--time`: it
    // files them under the start second, which the file doesn't keep. So the activity is read back
    // and what is missing added.
    return this.running()
      .andThen((stored) =>
        stored === null
          ? errAsync(
              tockError("bad-output", "tock started an activity but doesn't report it as running."),
            )
          : okAsync(stored),
      )
      .andThen((stored) =>
        request.note !== "" && stored.notes === ""
          ? this.addNote(request.note, null)
          : okAsync(stored),
      )
      .andThen((stored) => {
        const missing = request.tags.filter((tag) => !stored.tags.includes(tag));
        return missing.length > 0 ? this.addTags(missing, null) : okAsync(stored);
      });
  }
}

function keyArg(key: string | null): string[] {
  return key === null ? [] : [key];
}

export function reportArgs(filter: ReportFilter): string[] {
  const args: string[] = [];
  if (filter.from !== null) {
    args.push(`--from=${formatDay(filter.from)}`);
  }
  if (filter.to !== null) {
    args.push(`--to=${formatDay(filter.to)}`);
  }
  if (filter.project !== "") {
    args.push(`--project=${filter.project}`);
  }
  if (filter.description !== "") {
    args.push(`--description=${filter.description}`);
  }
  return args;
}

/** Values use the `--flag=value` form, so one that starts with "-" is never taken for a flag. */
export function startArgs(request: StartRequest): string[] {
  const args = [`--project=${request.project}`, `--description=${request.description}`];
  if (request.tags.length > 0) {
    args.push(`--tag=${request.tags.join(",")}`);
  }
  if (request.note !== "") {
    args.push(`--note=${request.note}`);
  }
  if (request.at !== null) {
    args.push(`--time=${formatClockTime(request.at)}`);
  }
  return args;
}
