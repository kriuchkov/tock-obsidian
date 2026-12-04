import type { ResultAsync } from "neverthrow";
import type { TockError } from "../../core/errors/errors.ts";
import type { Activity } from "../../core/models/activity.ts";
import type { ReportQuery } from "../../core/models/block-query.ts";
import type { DayRange } from "../../core/models/calendar.ts";
import { noteDay } from "../../core/models/notes.ts";
import { resolvePeriod } from "../../core/models/period.ts";
import type { BlockReport } from "../../core/models/tracking.ts";
import type { ActivityResolver, ReportResolver, TimeProvider } from "../../core/ports/ports.ts";

/** Reads through the tracker, so views that show the same days share one report. */
export class Reports implements ReportResolver {
  readonly #tracker: Pick<ActivityResolver, "report">;
  readonly #time: TimeProvider;

  constructor(tracker: Pick<ActivityResolver, "report">, time: TimeProvider) {
    this.#tracker = tracker;
    this.#time = time;
  }

  between(range: DayRange): ResultAsync<readonly Activity[], TockError> {
    return this.#tracker.report({ from: range.from, to: range.to, project: "", description: "" });
  }

  forBlock(query: ReportQuery, notePath: string): ResultAsync<BlockReport, TockError> {
    const range = resolvePeriod(query.period, noteDay(notePath) ?? this.#time.now());
    return this.#tracker
      .report({ ...range, project: query.project, description: query.description })
      .map((activities) => ({ range, activities }));
  }
}
