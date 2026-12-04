import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  elapsedMs,
  hasKey,
  latestRunning,
  type Activity,
} from "../../../src/core/models/activity.ts";
import { activity, at } from "../../support/builders.ts";

describe("elapsedMs", () => {
  const cases: { name: string; activity: Activity; now: Date; want: number }[] = [
    {
      name: "a running activity counts up to now",
      activity: activity({ start: at("2026-12-02T13:00:00") }),
      now: at("2026-12-02T13:30:00"),
      want: 30 * 60 * 1000,
    },
    {
      name: "a finished activity ignores now",
      activity: activity({ start: at("2026-12-02T09:00:00"), end: at("2026-12-02T09:15:00") }),
      now: at("2026-12-03T00:00:00"),
      want: 15 * 60 * 1000,
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(elapsedMs(tc.activity, tc.now), tc.want);
    });
  }
});

describe("latestRunning", () => {
  const older = activity({ description: "older", start: at("2026-12-02T08:00:00") });
  const newer = activity({ description: "newer", start: at("2026-12-02T09:00:00") });
  const done = activity({
    description: "done",
    start: at("2026-12-02T10:00:00"),
    end: at("2026-12-02T11:00:00"),
  });
  const cases: { name: string; activities: Activity[]; want: Activity | null }[] = [
    { name: "the newest of the running ones", activities: [older, done, newer], want: newer },
    { name: "none running", activities: [done], want: null },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(latestRunning(tc.activities), tc.want);
    });
  }
});

describe("hasKey", () => {
  const cases: { name: string; activity: Activity; want: boolean }[] = [
    {
      name: "an activity with tock's key takes notes and tags after the fact",
      activity: activity({ key: "2026-12-02-01" }),
      want: true,
    },
    { name: "one without a key doesn't", activity: activity(), want: false },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(hasKey(tc.activity), tc.want);
    });
  }
});
