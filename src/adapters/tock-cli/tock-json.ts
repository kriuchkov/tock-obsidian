import type { Activity } from "../../core/models/activity.ts";
import {
  REMINDER_STATUSES,
  type ReminderAlert,
  type ReminderOccurrence,
  type ReminderStatus,
} from "../../core/models/reminder.ts";
import type { TockInfo } from "../../core/models/tock-info.ts";
import { ok } from "neverthrow";
import {
  array,
  boolean,
  field,
  integer,
  isoDate,
  mismatch,
  nullable,
  object,
  optional,
  string,
  type Decoder,
} from "./json-decoder.ts";

/** tock's `models.Activity`. Its `duration` is skipped: the UI derives it from the times. */
export const activity: Decoder<Activity> = object<Activity>({
  project: field("project", string),
  description: field("description", string),
  start: field("start_time", isoDate),
  end: field("end_time", nullable(isoDate)),
  notes: field("notes", optional(string, "")),
  tags: field("tags", optional(array(string), [])),
  key: field("key", optional(nullable(string), null)),
});

/** `current` and `report` print a list, or null when it is empty. */
export const activityList: Decoder<Activity[]> = optional(array(activity), []);

/** `tock config --json`. */
export const tockInfo: Decoder<TockInfo> = object<TockInfo>({
  version: field("version", string),
  backend: field("backend", string),
  dataPath: field("data_path", optional(string, "")),
  notesPath: field("notes_path", optional(string, "")),
  remindersPath: field("reminders_path", optional(string, "")),
});

const reminderStatus: Decoder<ReminderStatus> = (value, path) => {
  const status = REMINDER_STATUSES.find((known) => known === value);
  return status === undefined
    ? mismatch(path, `one of ${REMINDER_STATUSES.join(", ")}`)
    : ok(status);
};

/** One entry of `tock remind list --json`; `done` and `snooze` print one too. */
export const reminderOccurrence: Decoder<ReminderOccurrence> = object<ReminderOccurrence>({
  id: field("id", integer),
  title: field("title", string),
  project: field("project", optional(string, "")),
  due: field("due", isoDate),
  allDay: field("all_day", optional(boolean, false)),
  every: field("every", optional(string, "")),
  status: field("status", reminderStatus),
  tags: field("tags", optional(array(string), [])),
  notes: field("notes", optional(string, "")),
});

const reminderAlert: Decoder<ReminderAlert> = object<ReminderAlert>({
  key: field("key", string),
  id: field("id", integer),
  day: field("date", string),
  title: field("title", string),
  subtitle: field("subtitle", optional(string, "")),
  body: field("body", optional(string, "")),
});

export const reminderList: Decoder<ReminderOccurrence[]> = optional(array(reminderOccurrence), []);

export const reminderAlerts: Decoder<ReminderAlert[]> = optional(array(reminderAlert), []);

/** `tock tray status --json`: {"enabled": true, "running": false}. */
export const trayStatus: Decoder<{ running: boolean }> = object<{ running: boolean }>({
  running: field("running", boolean),
});
