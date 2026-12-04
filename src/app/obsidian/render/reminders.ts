import { setTooltip } from "obsidian";
import { isSameDay } from "../../../core/models/calendar.ts";
import {
  isOpen,
  reminderSections,
  type ReminderOccurrence,
} from "../../../core/models/reminder.ts";
import type { ReminderActions } from "../reminder-actions.ts";
import { iconButton, projectDot } from "./blocks.ts";
import { formatDayLabel, formatTags, formatTime } from "./format.ts";

const STATUS_TEXT: Record<ReminderOccurrence["status"], string> = {
  pending: "",
  snoozed: "snoozed",
  overdue: "overdue",
  missed: "missed",
  done: "done",
};

function formatDue(occurrence: ReminderOccurrence, now: Date): string {
  const time = occurrence.allDay ? "all day" : formatTime(occurrence.due);
  return isSameDay(occurrence.due, now) ? time : `${formatDayLabel(occurrence.due)}, ${time}`;
}

export function renderReminderSections(
  parent: HTMLElement,
  occurrences: readonly ReminderOccurrence[],
  now: Date,
  actions: ReminderActions,
): void {
  const sections = reminderSections(occurrences, now);
  const groups: [string, readonly ReminderOccurrence[]][] = [
    ["Overdue", sections.overdue],
    ["Today", sections.today],
    ["Next days", sections.later],
  ];
  let shown = 0;
  for (const [title, items] of groups) {
    if (items.length === 0) {
      continue;
    }
    shown += items.length;
    parent.createDiv({ cls: "tock-reminder-group", text: title });
    renderReminderRows(parent, items, now, actions);
  }
  if (shown === 0) {
    parent.createDiv({ cls: "tock-empty", text: "No reminders coming up." });
  }
}

function renderReminderRows(
  parent: HTMLElement,
  occurrences: readonly ReminderOccurrence[],
  now: Date,
  actions: ReminderActions,
): void {
  const list = parent.createDiv({ cls: "tock-rows" });
  for (const occurrence of occurrences) {
    const row = list.createDiv({ cls: ["tock-row", "tock-reminder", `is-${occurrence.status}`] });
    projectDot(row, occurrence.project);
    const main = row.createDiv({ cls: "tock-row-main" });
    main.createDiv({ cls: "tock-row-title", text: occurrence.title });
    const meta = [
      formatDue(occurrence, now),
      occurrence.project,
      occurrence.every,
      formatTags(occurrence.tags),
      STATUS_TEXT[occurrence.status],
    ];
    main.createDiv({ cls: "tock-row-meta", text: meta.filter((part) => part !== "").join(" · ") });
    if (occurrence.notes !== "") {
      setTooltip(main, occurrence.notes);
    }
    if (isOpen(occurrence)) {
      const action = ["tock-row-action"];
      iconButton(row, "play", "Start tracking it", () => void actions.start(occurrence), action);
      iconButton(row, "alarm-clock", "Snooze", () => void actions.snooze(occurrence), action);
      iconButton(row, "check", "Done", () => void actions.done(occurrence), action);
    }
  }
}
