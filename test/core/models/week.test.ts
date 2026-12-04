import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { formatDay } from "../../../src/core/models/calendar.ts";
import { daySpans, type Span } from "../../../src/core/models/timeline.ts";
import {
  calendarRange,
  placeSpans,
  shiftAnchor,
  type CalendarMode,
} from "../../../src/core/models/week.ts";
import { activity, at } from "../../support/builders.ts";

const wednesday = at("2026-12-02T15:00:00");

function span(description: string, from: string, to: string): Span {
  const source = activity({
    description,
    start: at(`2026-12-02T${from}:00`),
    end: at(`2026-12-02T${to}:00`),
  });
  const [only] = daySpans([source], at("2026-12-02T12:00:00"), at("2026-12-02T23:00:00"));
  assert.ok(only);
  return only;
}

describe("calendarRange", () => {
  const cases: { name: string; mode: CalendarMode; want: string }[] = [
    { name: "a week runs Monday to Sunday", mode: "week", want: "2026-11-30..2026-12-06" },
    { name: "a day is itself", mode: "day", want: "2026-12-02..2026-12-02" },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      const range = calendarRange(tc.mode, wednesday);
      assert.equal(`${formatDay(range.from)}..${formatDay(range.to)}`, tc.want);
    });
  }
});

describe("shiftAnchor", () => {
  const cases: { name: string; mode: CalendarMode; step: -1 | 1; want: string }[] = [
    { name: "back a week", mode: "week", step: -1, want: "2026-11-25" },
    { name: "forward a day", mode: "day", step: 1, want: "2026-12-03" },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(formatDay(shiftAnchor(tc.mode, wednesday, tc.step)), tc.want);
    });
  }
});

describe("placeSpans", () => {
  const cases: { name: string; spans: Span[]; want: string[] }[] = [
    {
      name: "spans that don't overlap get the whole width",
      spans: [span("b", "10:00", "11:00"), span("a", "09:00", "10:00")],
      want: ["a 0/1", "b 0/1"],
    },
    {
      name: "overlapping spans sit side by side and share the lane count",
      spans: [
        span("a", "09:00", "11:00"),
        span("b", "09:30", "10:00"),
        span("c", "10:00", "10:30"),
        span("d", "12:00", "13:00"),
      ],
      want: ["a 0/2", "b 1/2", "c 1/2", "d 0/1"],
    },
    {
      name: "spans that start together: the one that ends first takes the first lane",
      spans: [span("a", "09:00", "11:00"), span("b", "09:00", "10:00")],
      want: ["b 0/2", "a 1/2"],
    },
    {
      name: "a chain of overlaps is one group",
      spans: [
        span("a", "09:00", "10:00"),
        span("b", "09:30", "10:30"),
        span("c", "10:15", "11:00"),
      ],
      want: ["a 0/2", "b 1/2", "c 0/2"],
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(
        placeSpans(tc.spans).map(
          ({ span: placed, lane, lanes }) =>
            `${placed.activity.description} ${String(lane)}/${String(lanes)}`,
        ),
        tc.want,
      );
    });
  }
});
