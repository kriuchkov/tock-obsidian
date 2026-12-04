import { formatDay, isSameDay } from "./calendar.ts";

/** Where an occurrence stands, as tock decides it: only the latest past undone one is overdue. */
export type ReminderStatus = "pending" | "snoozed" | "overdue" | "missed" | "done";

export const REMINDER_STATUSES: readonly ReminderStatus[] = [
  "pending",
  "snoozed",
  "overdue",
  "missed",
  "done",
];

/**
 * One occurrence of a reminder, as `tock remind list` gives it. `every` is the repeat rule, such as
 * "weekdays", and empty for a one-off.
 */
export interface ReminderOccurrence {
  readonly id: number;
  readonly title: string;
  readonly project: string;
  readonly due: Date;
  readonly allDay: boolean;
  readonly every: string;
  readonly status: ReminderStatus;
  readonly tags: readonly string[];
  readonly notes: string;
}

/** The periods `remind list` takes. "default" is overdue ones plus the next seven days. */
export type ReminderPeriod = "default" | "today" | "week" | "overdue";

/**
 * A moment to tell the user about, from `tock remind alerts`. Its key is unique per reminder,
 * occurrence and moment, so each shows once; its day, "2026-12-02", names the occurrence to act on.
 */
export interface ReminderAlert {
  readonly key: string;
  readonly id: number;
  readonly day: string;
  readonly title: string;
  readonly subtitle: string;
  readonly body: string;
}

/**
 * An occurrence by what tock needs to act on it: the reminder's id and the day, "2026-12-02".
 * The project is empty when the reminder has none, and null when not known, as for an alert.
 */
export interface OccurrenceRef {
  readonly id: number;
  readonly day: string;
  readonly title: string;
  readonly project: string | null;
}

export function occurrenceRef(occurrence: ReminderOccurrence): OccurrenceRef {
  return {
    id: occurrence.id,
    day: occurrenceDay(occurrence),
    title: occurrence.title,
    project: occurrence.project,
  };
}

/** An alert names its occurrence but not the reminder's project. */
export function alertRef(alert: ReminderAlert): OccurrenceRef {
  return { id: alert.id, day: alert.day, title: alert.title, project: null };
}

/** The day tock's `--date` takes for an occurrence. */
export function occurrenceDay(occurrence: ReminderOccurrence): string {
  return formatDay(occurrence.due);
}

/** Whether there is something left to do: done and missed ones are past acting on. */
export function isOpen(occurrence: ReminderOccurrence): boolean {
  return (
    occurrence.status === "pending" ||
    occurrence.status === "snoozed" ||
    occurrence.status === "overdue"
  );
}

/** Reminders grouped as the lists show them. */
export interface ReminderSections {
  readonly overdue: readonly ReminderOccurrence[];
  readonly today: readonly ReminderOccurrence[];
  readonly later: readonly ReminderOccurrence[];
}

/** Overdue first, then today's, then the days after, each in due order. */
export function reminderSections(
  occurrences: readonly ReminderOccurrence[],
  now: Date,
): ReminderSections {
  const sorted = [...occurrences].sort((a, b) => a.due.getTime() - b.due.getTime());
  return {
    overdue: sorted.filter((occurrence) => occurrence.status === "overdue"),
    today: sorted.filter(
      (occurrence) => occurrence.status !== "overdue" && isSameDay(occurrence.due, now),
    ),
    later: sorted.filter(
      (occurrence) =>
        occurrence.status !== "overdue" && !isSameDay(occurrence.due, now) && occurrence.due > now,
    ),
  };
}

/** What is worth a look now: every occurrence still open, and today's even once done or missed. */
export function comingReminders(
  occurrences: readonly ReminderOccurrence[],
  now: Date,
): ReminderOccurrence[] {
  return occurrences.filter((occurrence) => isOpen(occurrence) || isSameDay(occurrence.due, now));
}
