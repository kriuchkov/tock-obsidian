import type { Activity } from "../../src/core/models/activity.ts";
import type { ReminderAlert, ReminderOccurrence } from "../../src/core/models/reminder.ts";
import { DEFAULT_SETTINGS, type Settings } from "../../src/core/models/settings.ts";
import type { TockInfo } from "../../src/core/models/tock-info.ts";

export function at(iso: string): Date {
  return new Date(iso);
}

export function activity(overrides: Partial<Activity> = {}): Activity {
  return {
    project: "Backend",
    description: "API implementation",
    start: at("2026-12-02T13:08:00"),
    end: null,
    notes: "",
    tags: [],
    key: null,
    ...overrides,
  };
}

export function occurrence(overrides: Partial<ReminderOccurrence> = {}): ReminderOccurrence {
  return {
    id: 1,
    title: "Standup",
    project: "Meetings",
    due: at("2026-12-02T10:00:00"),
    allDay: false,
    every: "",
    status: "pending",
    tags: [],
    notes: "",
    ...overrides,
  };
}

export const sampleInfo: TockInfo = {
  version: "2.4.0",
  backend: "file",
  dataPath: "/home/user/.tock.txt",
  notesPath: "/home/user/.tock/notes",
  remindersPath: "/home/user/.tock/reminders.yaml",
};

export function settings(overrides: Partial<Settings> = {}): { get(): Settings } {
  const current = { ...DEFAULT_SETTINGS, ...overrides };
  return { get: () => current };
}

export function alert(key: string): ReminderAlert {
  return {
    key,
    id: 1,
    day: "2026-12-02",
    title: "Standup",
    subtitle: "Meetings",
    body: "",
  };
}
