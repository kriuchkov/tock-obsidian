import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Activity } from "../../../src/core/models/activity.ts";
import { formatDay } from "../../../src/core/models/calendar.ts";
import { groupByDay, projectTotals, totalMs } from "../../../src/core/models/report.ts";
import { activity, at } from "../../support/builders.ts";

const now = at("2026-12-02T14:00:00");
const log = [
  activity({
    project: "Meetings",
    start: at("2026-12-01T09:00:00"),
    end: at("2026-12-01T09:15:00"),
  }),
  activity({
    project: "Backend",
    start: at("2026-12-02T09:15:00"),
    end: at("2026-12-02T11:45:00"),
  }),
  activity({ project: "Backend", start: at("2026-12-02T13:00:00") }),
];
const minutes = (ms: number): number => ms / 60_000;

describe("totalMs", () => {
  const cases: { name: string; activities: Activity[]; want: number }[] = [
    { name: "finished ones, and the running one up to now", activities: log, want: 15 + 150 + 60 },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(minutes(totalMs(tc.activities, now)), tc.want);
    });
  }
});

describe("projectTotals", () => {
  const cases: { name: string; activities: Activity[]; want: [string, number, number][] }[] = [
    {
      name: "per project, largest first, with its share in percent",
      activities: log,
      want: [
        ["Backend", 210, 93],
        ["Meetings", 15, 7],
      ],
    },
    {
      name: "projects with the same time, by name",
      activities: [
        activity({
          project: "Meetings",
          start: at("2026-12-01T09:00:00"),
          end: at("2026-12-01T09:15:00"),
        }),
        activity({
          project: "Backend",
          start: at("2026-12-01T10:00:00"),
          end: at("2026-12-01T10:15:00"),
        }),
      ],
      want: [
        ["Backend", 15, 50],
        ["Meetings", 15, 50],
      ],
    },
    {
      name: "no time at all, no share",
      activities: [activity({ start: at("2026-12-01T09:00:00"), end: at("2026-12-01T09:00:00") })],
      want: [["Backend", 0, 0]],
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(
        projectTotals(tc.activities, now).map((total) => [
          total.project,
          minutes(total.ms),
          Math.round(total.share * 100),
        ]),
        tc.want,
      );
    });
  }
});

describe("groupByDay", () => {
  const cases: { name: string; activities: Activity[]; want: [string, number, number][] }[] = [
    {
      name: "by start day, in time order",
      activities: [...log].reverse(),
      want: [
        ["2026-12-01", 1, 15],
        ["2026-12-02", 2, 210],
      ],
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(
        groupByDay(tc.activities).map((group) => [
          formatDay(group.day),
          group.activities.length,
          minutes(totalMs(group.activities, now)),
        ]),
        tc.want,
      );
    });
  }
});
