import { addDays, startOfDay, startOfWeek } from "./calendar.ts";

/** The periods `tock report` takes as flags. */
export type RelativePeriod = "today" | "yesterday" | "week" | "month" | "quarter" | "year";

export type Period =
  | { readonly kind: "all" }
  | { readonly kind: "relative"; readonly name: RelativePeriod }
  | { readonly kind: "between"; readonly from: Date | null; readonly to: Date | null };

/** Days to report on; a null end is open, as with `--from` alone. */
export interface OpenRange {
  readonly from: Date | null;
  readonly to: Date | null;
}

/**
 * The days a period covers, counted from `anchor`. The anchor is today, or a daily note's
 * date, so an old note keeps showing its own day.
 */
export function resolvePeriod(period: Period, anchor: Date): OpenRange {
  switch (period.kind) {
    case "all":
      return { from: null, to: null };
    case "between":
      return { from: period.from, to: period.to };
    case "relative":
      return relativeRange(period.name, startOfDay(anchor));
  }
}

function relativeRange(name: RelativePeriod, day: Date): OpenRange {
  const year = day.getFullYear();
  const month = day.getMonth();
  switch (name) {
    case "today":
      return { from: day, to: day };
    case "yesterday": {
      const yesterday = addDays(day, -1);
      return { from: yesterday, to: yesterday };
    }
    case "week": {
      const monday = startOfWeek(day);
      return { from: monday, to: addDays(monday, 6) };
    }
    case "month":
      return { from: new Date(year, month, 1), to: new Date(year, month + 1, 0) };
    case "quarter": {
      const first = month - (month % 3);
      return { from: new Date(year, first, 1), to: new Date(year, first + 3, 0) };
    }
    case "year":
      return { from: new Date(year, 0, 1), to: new Date(year, 11, 31) };
  }
}
