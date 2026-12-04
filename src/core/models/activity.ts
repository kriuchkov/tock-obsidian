/**
 * A tracked span of work as tock reports it; `end` is null while it runs. `key` is tock's
 * DATE-INDEX key, such as "2026-12-02-01", which note, tag and edit take: the activity's place
 * among those started that day, so it holds only until that day changes. A tock that doesn't
 * print it gives null.
 */
export interface Activity {
  readonly project: string;
  readonly description: string;
  readonly start: Date;
  readonly end: Date | null;
  readonly notes: string;
  readonly tags: readonly string[];
  readonly key: string | null;
}

/** An activity that tock can name, so a note or tags can go onto it after the fact. */
export type KeyedActivity = Activity & { readonly key: string };

export function hasKey(activity: Activity): activity is KeyedActivity {
  return activity.key !== null;
}

export function isRunning(activity: Activity): boolean {
  return activity.end === null;
}

export function elapsedMs(activity: Activity, now: Date): number {
  const end = activity.end ?? now;
  return Math.max(0, end.getTime() - activity.start.getTime());
}

/** tock keeps one activity running, but its output allows a list: the newest one counts. */
export function latestRunning(activities: readonly Activity[]): Activity | null {
  let latest: Activity | null = null;
  for (const activity of activities) {
    if (
      isRunning(activity) &&
      (latest === null || activity.start.getTime() > latest.start.getTime())
    ) {
      latest = activity;
    }
  }
  return latest;
}
