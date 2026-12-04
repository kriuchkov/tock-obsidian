import { addDays, startOfDay, startOfWeek, type DayRange } from "./calendar.ts";
import type { Span } from "./timeline.ts";

export type CalendarMode = "day" | "week";

/** The days a calendar page shows around `anchor`: its week from Monday, or the day itself. */
export function calendarRange(mode: CalendarMode, anchor: Date): DayRange {
  const from = mode === "week" ? startOfWeek(anchor) : startOfDay(anchor);
  return { from, to: addDays(from, mode === "week" ? 6 : 0) };
}

export function shiftAnchor(mode: CalendarMode, anchor: Date, step: -1 | 1): Date {
  return addDays(anchor, step * (mode === "week" ? 7 : 1));
}

/** A span with its place among those it overlaps: lane `lane` of `lanes` side by side. */
export interface PlacedSpan {
  readonly span: Span;
  readonly lane: number;
  readonly lanes: number;
}

/**
 * Puts overlapping spans side by side. Each span takes the first lane free at its start; spans
 * that overlap, directly or through others, share a lane count so their widths match.
 */
export function placeSpans(spans: readonly Span[]): PlacedSpan[] {
  const sorted = [...spans].sort(
    (a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute,
  );
  const placed: PlacedSpan[] = [];
  let group: { span: Span; lane: number }[] = [];
  let laneEnds: number[] = [];
  let groupEnd = -Infinity;
  const closeGroup = (): void => {
    for (const item of group) {
      placed.push({ ...item, lanes: laneEnds.length });
    }
    group = [];
    laneEnds = [];
  };
  for (const span of sorted) {
    if (span.startMinute >= groupEnd) {
      closeGroup();
    }
    let lane = laneEnds.findIndex((end) => end <= span.startMinute);
    if (lane === -1) {
      lane = laneEnds.length;
    }
    laneEnds[lane] = span.endMinute;
    group.push({ span, lane });
    groupEnd = Math.max(groupEnd, span.endMinute);
  }
  closeGroup();
  return placed;
}
