import { moment } from "obsidian";
import type { Activity } from "../../../core/models/activity.ts";
import { isSameDay } from "../../../core/models/calendar.ts";
import type { OpenRange } from "../../../core/models/period.ts";

/** Obsidian sets moment's locale to the app's language; dates follow it. */
function format(date: Date, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(moment.locale(), options).format(date);
}

export function formatTime(date: Date): string {
  return format(date, { hour: "numeric", minute: "2-digit" });
}

export function formatDayLabel(day: Date): string {
  return format(day, { weekday: "short", day: "numeric", month: "short" });
}

export function formatRangeLabel(range: OpenRange): string {
  const { from, to } = range;
  if (from === null) {
    return to === null ? "All time" : `Until ${formatDayLabel(to)}`;
  }
  if (to === null) {
    return `Since ${formatDayLabel(from)}`;
  }
  if (isSameDay(from, to)) {
    return formatDayLabel(from);
  }
  const sameYear = from.getFullYear() === to.getFullYear();
  const start = format(
    from,
    sameYear
      ? { day: "numeric", month: "short" }
      : { day: "numeric", month: "short", year: "numeric" },
  );
  return `${start} – ${format(to, { day: "numeric", month: "short", year: "numeric" })}`;
}

export function formatTimes(activity: Activity): string {
  return `${formatTime(activity.start)} – ${activity.end === null ? "now" : formatTime(activity.end)}`;
}

export function activityLabel(activity: Activity): string {
  return `${activity.project} · ${activity.description}`;
}

export function formatTags(tags: readonly string[]): string {
  return tags.map((tag) => `#${tag}`).join(" ");
}

export function percent(fraction: number): string {
  return `${(fraction * 100).toFixed(2)}%`;
}
