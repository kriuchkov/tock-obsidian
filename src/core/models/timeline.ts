import { isRunning, type Activity } from "./activity.ts";
import { addDays, startOfDay } from "./calendar.ts";

const MS_PER_MINUTE = 60_000;

/**
 * The activities that touch `day`, cut to it and in time order. One that crosses midnight
 * shows on both days; a running one ends at midnight on the days before today.
 */
export function activitiesOn(activities: readonly Activity[], day: Date, now: Date): Activity[] {
  return daySpans(activities, day, now).map((span) => span.activity);
}

/** `activity` cut to [from, to), or null when it doesn't reach into it. */
function clip(activity: Activity, from: Date, to: Date, now: Date): Activity | null {
  const end = activity.end ?? (now.getTime() >= to.getTime() ? to : null);
  if (
    activity.start.getTime() >= to.getTime() ||
    (end !== null && end.getTime() <= from.getTime())
  ) {
    return null;
  }
  const start = activity.start.getTime() < from.getTime() ? from : activity.start;
  return { ...activity, start, end: end !== null && end.getTime() > to.getTime() ? to : end };
}

/**
 * Where an activity sits on its day, in minutes after midnight: the part of it on this day, and the
 * whole one as tock reported it.
 */
export interface Span {
  readonly activity: Activity;
  readonly source: Activity;
  readonly startMinute: number;
  readonly endMinute: number;
  readonly running: boolean;
}

export function daySpans(activities: readonly Activity[], day: Date, now: Date): Span[] {
  const from = startOfDay(day);
  const to = addDays(from, 1);
  const minute = (date: Date): number => (date.getTime() - from.getTime()) / MS_PER_MINUTE;
  return activities
    .flatMap((source) => {
      const activity = clip(source, from, to, now);
      return activity === null
        ? []
        : [
            {
              activity,
              source,
              startMinute: minute(activity.start),
              endMinute: minute(activity.end ?? now),
              running: isRunning(activity),
            },
          ];
    })
    .sort((a, b) => a.startMinute - b.startMinute);
}

/** Whole hours, `from` included and `to` excluded. */
export interface HourWindow {
  readonly from: number;
  readonly to: number;
}

const WORKING_HOURS: HourWindow = { from: 8, to: 20 };

/** The working day, widened to whole hours that hold every span. */
export function hourWindow(spans: readonly Span[]): HourWindow {
  let { from, to } = WORKING_HOURS;
  for (const span of spans) {
    from = Math.min(from, Math.floor(span.startMinute / 60));
    to = Math.max(to, Math.ceil(span.endMinute / 60));
  }
  return { from, to };
}
