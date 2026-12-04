import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { formatDay } from "../../../src/core/models/calendar.ts";
import { resolvePeriod, type OpenRange, type Period } from "../../../src/core/models/period.ts";
import { at } from "../../support/builders.ts";

function days(range: OpenRange): string {
  return `${range.from === null ? "*" : formatDay(range.from)}..${range.to === null ? "*" : formatDay(range.to)}`;
}

describe("resolvePeriod", () => {
  const wednesday = at("2026-12-02T15:00:00");
  const cases: { name: string; period: Period; anchor: Date; want: string }[] = [
    {
      name: "today",
      period: { kind: "relative", name: "today" },
      anchor: wednesday,
      want: "2026-12-02..2026-12-02",
    },
    {
      name: "yesterday",
      period: { kind: "relative", name: "yesterday" },
      anchor: wednesday,
      want: "2026-12-01..2026-12-01",
    },
    {
      name: "yesterday across February's end",
      period: { kind: "relative", name: "yesterday" },
      anchor: at("2026-03-01T09:00:00"),
      want: "2026-02-28..2026-02-28",
    },
    {
      name: "the week, Monday to Sunday",
      period: { kind: "relative", name: "week" },
      anchor: wednesday,
      want: "2026-11-30..2026-12-06",
    },
    {
      name: "the month",
      period: { kind: "relative", name: "month" },
      anchor: wednesday,
      want: "2026-12-01..2026-12-31",
    },
    {
      name: "the quarter",
      period: { kind: "relative", name: "quarter" },
      anchor: wednesday,
      want: "2026-10-01..2026-12-31",
    },
    {
      name: "the year",
      period: { kind: "relative", name: "year" },
      anchor: wednesday,
      want: "2026-01-01..2026-12-31",
    },
    {
      name: "all time is open at both ends",
      period: { kind: "all" },
      anchor: wednesday,
      want: "*..*",
    },
    {
      name: "an open range passes through",
      period: { kind: "between", from: at("2026-11-01T00:00:00"), to: null },
      anchor: wednesday,
      want: "2026-11-01..*",
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(days(resolvePeriod(tc.period, tc.anchor)), tc.want);
    });
  }
});
