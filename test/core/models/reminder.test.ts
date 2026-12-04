import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  alertRef,
  comingReminders,
  isOpen,
  occurrenceDay,
  occurrenceRef,
  reminderSections,
  type OccurrenceRef,
  type ReminderAlert,
  type ReminderOccurrence,
  type ReminderStatus,
} from "../../../src/core/models/reminder.ts";
import { at, occurrence } from "../../support/builders.ts";

const now = at("2026-12-02T12:00:00");
const titles = (items: readonly ReminderOccurrence[]): string[] => items.map((item) => item.title);

describe("reminderSections", () => {
  const cases: {
    name: string;
    list: ReminderOccurrence[];
    want: { overdue: string[]; today: string[]; later: string[] };
  }[] = [
    {
      name: "overdue, today in due order, then later; old missed ones drop out",
      list: [
        occurrence({ title: "later", due: at("2026-12-04T09:00:00") }),
        occurrence({ title: "afternoon", due: at("2026-12-02T15:00:00") }),
        occurrence({ title: "overdue", due: at("2026-12-01T09:00:00"), status: "overdue" }),
        occurrence({ title: "done today", due: at("2026-12-02T09:00:00"), status: "done" }),
        occurrence({ title: "missed", due: at("2026-11-30T09:00:00"), status: "missed" }),
      ],
      want: { overdue: ["overdue"], today: ["done today", "afternoon"], later: ["later"] },
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      const sections = reminderSections(tc.list, now);
      assert.deepEqual(
        {
          overdue: titles(sections.overdue),
          today: titles(sections.today),
          later: titles(sections.later),
        },
        tc.want,
      );
    });
  }
});

describe("comingReminders", () => {
  const cases: { name: string; list: ReminderOccurrence[]; want: string[] }[] = [
    {
      name: "every open one, and today's even once done or missed",
      list: [
        occurrence({ title: "open later", due: at("2026-12-04T09:00:00") }),
        occurrence({ title: "done today", due: at("2026-12-02T09:00:00"), status: "done" }),
        occurrence({ title: "done yesterday", due: at("2026-12-01T09:00:00"), status: "done" }),
        occurrence({ title: "missed", due: at("2026-11-30T09:00:00"), status: "missed" }),
      ],
      want: ["open later", "done today"],
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(titles(comingReminders(tc.list, now)), tc.want);
    });
  }
});

describe("occurrenceRef", () => {
  const cases: { name: string; occurrence: ReminderOccurrence; want: OccurrenceRef }[] = [
    {
      name: "names its project, even an empty one",
      occurrence: occurrence({ project: "" }),
      want: { id: 1, day: "2026-12-02", title: "Standup", project: "" },
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(occurrenceRef(tc.occurrence), tc.want);
    });
  }
});

describe("alertRef", () => {
  const cases: { name: string; alert: ReminderAlert; want: OccurrenceRef }[] = [
    {
      name: "an alert leaves the project unknown",
      alert: {
        key: "k",
        id: 3,
        day: "2026-12-05",
        title: "Review",
        subtitle: "",
        body: "",
      },
      want: { id: 3, day: "2026-12-05", title: "Review", project: null },
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(alertRef(tc.alert), tc.want);
    });
  }
});

describe("isOpen", () => {
  const cases: { name: string; status: ReminderStatus; want: boolean }[] = [
    { name: "pending", status: "pending", want: true },
    { name: "snoozed", status: "snoozed", want: true },
    { name: "overdue", status: "overdue", want: true },
    { name: "missed", status: "missed", want: false },
    { name: "done", status: "done", want: false },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(isOpen(occurrence({ status: tc.status })), tc.want);
    });
  }
});

describe("occurrenceDay", () => {
  const cases: { name: string; occurrence: ReminderOccurrence; want: string }[] = [
    {
      name: "the local due date",
      occurrence: occurrence({ due: at("2026-12-02T00:00:00"), allDay: true }),
      want: "2026-12-02",
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(occurrenceDay(tc.occurrence), tc.want);
    });
  }
});
