import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  addDays,
  daysOf,
  formatDay,
  isSameDay,
  parseClockTime,
  parseDay,
  startOfWeek,
  type ClockTime,
  type DayRange,
} from "../../../src/core/models/calendar.ts";
import { at } from "../../support/builders.ts";

describe("parseClockTime", () => {
  const cases: { name: string; text: string; want: ClockTime | null }[] = [
    { name: "H:MM", text: "9:05", want: { hours: 9, minutes: 5 } },
    { name: "HH:MM, trimmed", text: " 17:30 ", want: { hours: 17, minutes: 30 } },
    { name: "an hour past 23", text: "24:00", want: null },
    { name: "a minute past 59", text: "12:60", want: null },
    { name: "one-digit minutes", text: "7:5", want: null },
    { name: "a word", text: "noon", want: null },
    { name: "empty", text: "", want: null },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(parseClockTime(tc.text), tc.want);
    });
  }
});

describe("parseDay", () => {
  const cases: { name: string; text: string; want: Date | null }[] = [
    { name: "a local day", text: "2026-12-02", want: at("2026-12-02T00:00:00") },
    { name: "a day the month doesn't have", text: "2026-02-30", want: null },
    { name: "a month past 12", text: "2026-13-01", want: null },
    { name: "another format", text: "02.12.2026", want: null },
    { name: "an unpadded day", text: "2026-12-2", want: null },
    { name: "empty", text: "", want: null },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(parseDay(tc.text), tc.want);
    });
  }
});

describe("addDays", () => {
  const cases: { name: string; date: Date; days: number; want: string }[] = [
    {
      name: "back across a month end",
      date: at("2026-12-02T10:00:00"),
      days: -2,
      want: "2026-11-30",
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(formatDay(addDays(tc.date, tc.days)), tc.want);
    });
  }
});

describe("isSameDay", () => {
  const cases: { name: string; a: Date; b: Date; want: boolean }[] = [
    {
      name: "both ends of one local day",
      a: at("2026-12-02T00:01:00"),
      b: at("2026-12-02T23:59:00"),
      want: true,
    },
    {
      name: "a minute apart across midnight",
      a: at("2026-12-02T23:59:00"),
      b: at("2026-12-03T00:00:00"),
      want: false,
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(isSameDay(tc.a, tc.b), tc.want);
    });
  }
});

describe("startOfWeek", () => {
  const cases: { name: string; date: Date; want: string }[] = [
    {
      name: "a Wednesday goes back to Monday, as in tock",
      date: at("2026-12-02T10:00:00"),
      want: "2026-11-30",
    },
    {
      name: "late on Sunday is still the same week",
      date: at("2026-12-06T23:00:00"),
      want: "2026-11-30",
    },
    {
      name: "Monday at midnight is its own start",
      date: at("2026-11-30T00:00:00"),
      want: "2026-11-30",
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(formatDay(startOfWeek(tc.date)), tc.want);
    });
  }
});

describe("daysOf", () => {
  const cases: { name: string; range: DayRange; want: string[] }[] = [
    {
      name: "every day, both ends included",
      range: { from: at("2026-11-30T00:00:00"), to: at("2026-12-06T00:00:00") },
      want: [
        "2026-11-30",
        "2026-12-01",
        "2026-12-02",
        "2026-12-03",
        "2026-12-04",
        "2026-12-05",
        "2026-12-06",
      ],
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(daysOf(tc.range).map(formatDay), tc.want);
    });
  }
});
