import type { Activity } from "./activity.ts";
import { clockTimeOf, isSameDay, type ClockTime } from "./calendar.ts";

/** A project and description worked on lately: what "continue" offers. */
export interface RecentWork {
  readonly project: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly lastStart: Date;
}

function newestFirst(activities: readonly Activity[]): Activity[] {
  return [...activities].sort((a, b) => b.start.getTime() - a.start.getTime());
}

/** One entry per project and description, newest first. */
export function recentWork(activities: readonly Activity[], limit: number): RecentWork[] {
  const seen = new Set<string>();
  const result: RecentWork[] = [];
  for (const activity of newestFirst(activities)) {
    const key = JSON.stringify([activity.project, activity.description]);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push({
      project: activity.project,
      description: activity.description,
      tags: activity.tags,
      lastStart: activity.start,
    });
    if (result.length === limit) {
      break;
    }
  }
  return result;
}

/** Project names, most recently used first. */
export function knownProjects(activities: readonly Activity[]): string[] {
  return [...new Set(newestFirst(activities).map((activity) => activity.project))];
}

export function lastStoppedAt(activities: readonly Activity[]): Date | null {
  let latest: Date | null = null;
  for (const { end } of activities) {
    if (end !== null && (latest === null || end.getTime() > latest.getTime())) {
      latest = end;
    }
  }
  return latest;
}

/**
 * The last stop as a start time to offer: `--time` takes a time of today, so only today's counts.
 */
export function lastStopToday(lastStop: Date | null, now: Date): ClockTime | null {
  return lastStop !== null && isSameDay(lastStop, now) ? clockTimeOf(lastStop) : null;
}
