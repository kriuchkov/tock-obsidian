import { elapsedMs, type Activity } from "./activity.ts";
import { formatDay, startOfDay } from "./calendar.ts";

/** One project's time in a report, and its share of the whole, 0 to 1. */
export interface ProjectTotal {
  readonly project: string;
  readonly ms: number;
  readonly share: number;
}

export function totalMs(activities: readonly Activity[], now: Date): number {
  return activities.reduce((sum, activity) => sum + elapsedMs(activity, now), 0);
}

/** Time per project, largest first. */
export function projectTotals(activities: readonly Activity[], now: Date): ProjectTotal[] {
  const byProject = new Map<string, number>();
  for (const activity of activities) {
    byProject.set(
      activity.project,
      (byProject.get(activity.project) ?? 0) + elapsedMs(activity, now),
    );
  }
  const total = totalMs(activities, now);
  return [...byProject]
    .map(([project, ms]) => ({ project, ms, share: total === 0 ? 0 : ms / total }))
    .sort((a, b) => b.ms - a.ms || a.project.localeCompare(b.project));
}

/** The activities that start on one day. */
export interface DayGroup {
  readonly day: Date;
  readonly activities: readonly Activity[];
}

/** Activities by the day they start on, both in time order. */
export function groupByDay(activities: readonly Activity[]): DayGroup[] {
  const groups = new Map<string, { day: Date; activities: Activity[] }>();
  for (const activity of [...activities].sort((a, b) => a.start.getTime() - b.start.getTime())) {
    const key = formatDay(activity.start);
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, { day: startOfDay(activity.start), activities: [activity] });
    } else {
      group.activities.push(activity);
    }
  }
  return [...groups.values()];
}
