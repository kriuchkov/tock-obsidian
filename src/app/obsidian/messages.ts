import { Notice } from "obsidian";
import type { ResultAsync } from "neverthrow";
import type { TockError } from "../../core/errors/errors.ts";
import { elapsedMs, type Activity } from "../../core/models/activity.ts";
import { BLOCK_COMMANDS, type BlockQueryError } from "../../core/models/block-query.ts";
import { formatShort } from "../../core/models/duration.ts";
import { activityLabel } from "./render/format.ts";

const ERROR_NOTICE_MS = 8000;

export const NOT_FOUND = "tock was not found. Install it with `brew install tock`";

export function describeError(failure: TockError): string {
  switch (failure.kind) {
    case "not-configured":
      return "Set the path to tock in Settings → Tock.";
    case "not-found":
      return `${NOT_FOUND}, then press Detect in Settings → Tock.`;
    case "timeout":
      return `tock didn't answer in time: ${failure.message}`;
    case "unsupported":
      return `This needs a newer tock (${failure.message}). Update it with \`brew upgrade tock\`.`;
    case "bad-output":
      return `${failure.message} Update tock and the plugin.`;
    case "failed":
      return `tock: ${failure.message}`;
  }
}

export function describeBlockError(error: BlockQueryError): string {
  switch (error.reason) {
    case "empty":
      return `Write a tock command in the block, such as "report --today".`;
    case "unclosed-quote":
      return "A quote isn't closed.";
    case "unsupported-command":
      return `Blocks only read: they run ${new Intl.ListFormat("en").format(BLOCK_COMMANDS)}, so opening a note never changes your log. "${error.command}" isn't one of them. Start tracking with the Start command or the status bar.`;
    case "unknown-flag":
      return `${error.flag} isn't a flag this block takes.`;
    case "missing-value":
      return `${error.flag} needs a value.`;
    case "bad-date":
      return `${error.flag} takes a date such as 2026-12-02, not "${error.value}".`;
    case "many-periods":
      return `Use one period: ${new Intl.ListFormat("en", { type: "disjunction" }).format(error.periods)}.`;
    case "unexpected-argument":
      return `"${error.value}" isn't something this block takes.`;
  }
}

export function startedMessage(started: Activity): string {
  return `Started ${activityLabel(started)}.`;
}

export function stoppedMessage(stopped: Activity | null, now: Date): string {
  return stopped === null
    ? "Nothing is running."
    : `Stopped ${activityLabel(stopped)} after ${formatShort(elapsedMs(stopped, now))}.`;
}

export function showError(error: TockError): void {
  new Notice(describeError(error), ERROR_NOTICE_MS);
}

/** Shows what a finished action did, in the words `describe` gives, or what went wrong. */
export function withNotice<T>(
  outcome: ResultAsync<T, TockError>,
  describe: (value: T) => string | null,
): Promise<void> {
  return outcome.match((value) => {
    const message = describe(value);
    if (message !== null) {
      new Notice(message);
    }
  }, showError);
}
