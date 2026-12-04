import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Activity } from "../../../src/core/models/activity.ts";
import type { ClockTime } from "../../../src/core/models/calendar.ts";
import {
  knownProjects,
  lastStopToday,
  lastStoppedAt,
  recentWork,
} from "../../../src/core/models/recent.ts";
import { activity, at } from "../../support/builders.ts";

const log = [
  activity({
    description: "Standup",
    project: "Meetings",
    start: at("2026-12-01T09:00:00"),
    end: at("2026-12-01T09:15:00"),
  }),
  activity({
    description: "Rate limiter",
    start: at("2026-12-01T10:00:00"),
    end: at("2026-12-01T12:00:00"),
  }),
  activity({
    description: "Standup",
    project: "Meetings",
    start: at("2026-12-02T09:00:00"),
    end: at("2026-12-02T09:15:00"),
  }),
  activity({
    description: "Mockups",
    project: "tock",
    start: at("2026-12-02T11:40:00"),
    end: at("2026-12-02T12:30:00"),
  }),
];

describe("recentWork", () => {
  const cases: { name: string; limit: number; want: string[] }[] = [
    {
      name: "one entry per project and description, newest first",
      limit: 10,
      want: ["Mockups", "Standup", "Rate limiter"],
    },
    { name: "no more than the limit", limit: 1, want: ["Mockups"] },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(
        recentWork(log, tc.limit).map((work) => work.description),
        tc.want,
      );
    });
  }
});

describe("knownProjects", () => {
  const cases: { name: string; activities: Activity[]; want: string[] }[] = [
    {
      name: "each project once, the most recent first",
      activities: log,
      want: ["tock", "Meetings", "Backend"],
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(knownProjects(tc.activities), tc.want);
    });
  }
});

describe("lastStoppedAt", () => {
  const cases: { name: string; activities: Activity[]; want: Date | null }[] = [
    {
      name: "the latest end; a running activity has none",
      activities: [...log, activity({ start: at("2026-12-02T13:00:00") })],
      want: at("2026-12-02T12:30:00"),
    },
    { name: "nothing stopped", activities: [activity()], want: null },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(lastStoppedAt(tc.activities), tc.want);
    });
  }
});

describe("lastStopToday", () => {
  const stop = at("2026-12-02T12:30:00");
  const cases: { name: string; lastStop: Date | null; now: Date; want: ClockTime | null }[] = [
    {
      name: "offered as a start time on its own day",
      lastStop: stop,
      now: at("2026-12-02T15:00:00"),
      want: { hours: 12, minutes: 30 },
    },
    { name: "not on the next day", lastStop: stop, now: at("2026-12-03T09:00:00"), want: null },
    { name: "no stop yet", lastStop: null, now: at("2026-12-02T15:00:00"), want: null },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(lastStopToday(tc.lastStop, tc.now), tc.want);
    });
  }
});
