import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Activity } from "../../../src/core/models/activity.ts";
import {
  activitiesOn,
  daySpans,
  hourWindow,
  type HourWindow,
  type Span,
} from "../../../src/core/models/timeline.ts";
import { activity, at } from "../../support/builders.ts";

const overnight = activity({
  description: "deploy",
  start: at("2026-12-01T23:00:00"),
  end: at("2026-12-02T01:30:00"),
});
const running = activity({ description: "running", start: at("2026-12-01T22:00:00") });
const monday = at("2026-12-01T12:00:00");
const tuesday = at("2026-12-02T12:00:00");
const now = at("2026-12-02T10:00:00");
const early = activity({
  description: "early",
  start: at("2026-12-02T09:00:00"),
  end: at("2026-12-02T10:00:00"),
});
const late = activity({
  description: "late",
  start: at("2026-12-02T11:00:00"),
  end: at("2026-12-02T12:00:00"),
});

describe("activitiesOn", () => {
  const cases: { name: string; activity: Activity; day: Date; want: [Date, Date | null][] }[] = [
    {
      name: "an overnight one is cut at midnight on its first day",
      activity: overnight,
      day: monday,
      want: [[at("2026-12-01T23:00:00"), at("2026-12-02T00:00:00")]],
    },
    {
      name: "and shows the rest on the next",
      activity: overnight,
      day: tuesday,
      want: [[at("2026-12-02T00:00:00"), at("2026-12-02T01:30:00")]],
    },
    {
      name: "a day it doesn't touch",
      activity: overnight,
      day: at("2026-12-03T12:00:00"),
      want: [],
    },
    {
      name: "a running one ends at midnight on a past day",
      activity: running,
      day: monday,
      want: [[at("2026-12-01T22:00:00"), at("2026-12-02T00:00:00")]],
    },
    {
      name: "and runs on today",
      activity: running,
      day: now,
      want: [[at("2026-12-02T00:00:00"), null]],
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(
        activitiesOn([tc.activity], tc.day, now).map((cut) => [cut.start, cut.end]),
        tc.want,
      );
    });
  }
});

describe("daySpans", () => {
  const midnight = at("2026-12-02T00:00:00");
  const cases: { name: string; activities: Activity[]; day: Date; want: Span[] }[] = [
    {
      name: "a cut span keeps the whole activity as its source",
      activities: [overnight],
      day: tuesday,
      want: [
        {
          activity: { ...overnight, start: midnight },
          source: overnight,
          startMinute: 0,
          endMinute: 90,
          running: false,
        },
      ],
    },
    {
      name: "a running span reaches now",
      activities: [running],
      day: now,
      want: [
        {
          activity: { ...running, start: midnight },
          source: running,
          startMinute: 0,
          endMinute: 600,
          running: true,
        },
      ],
    },
    {
      name: "spans in the order they start",
      activities: [late, early],
      day: tuesday,
      want: [
        { activity: early, source: early, startMinute: 9 * 60, endMinute: 10 * 60, running: false },
        { activity: late, source: late, startMinute: 11 * 60, endMinute: 12 * 60, running: false },
      ],
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(daySpans(tc.activities, tc.day, now), tc.want);
    });
  }
});

describe("hourWindow", () => {
  const cases: { name: string; spans: Span[]; want: HourWindow }[] = [
    { name: "the working day when there is nothing", spans: [], want: { from: 8, to: 20 } },
    {
      name: "widened to fit an early span",
      spans: daySpans([overnight], tuesday, now),
      want: { from: 0, to: 20 },
    },
    {
      name: "widened to fit a late one",
      spans: daySpans([overnight], monday, now),
      want: { from: 8, to: 24 },
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(hourWindow(tc.spans), tc.want);
    });
  }
});
