import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { formatClock, formatShort } from "../../../src/core/models/duration.ts";

describe("formatClock", () => {
  const cases: { name: string; ms: number; want: string }[] = [
    { name: "zero", ms: 0, want: "00:00:00" },
    {
      name: "padded like tock, without the milliseconds",
      ms: (1 * 3600 + 24 * 60 + 10) * 1000 + 999,
      want: "01:24:10",
    },
    { name: "hours past 99", ms: 125 * 3600 * 1000, want: "125:00:00" },
    { name: "a negative time reads as zero", ms: -5000, want: "00:00:00" },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(formatClock(tc.ms), tc.want);
    });
  }
});

describe("formatShort", () => {
  const cases: { name: string; ms: number; want: string }[] = [
    { name: "under an hour shows minutes only", ms: 50 * 60 * 1000, want: "50m" },
    {
      name: "hours and padded minutes, without the seconds",
      ms: (3 * 3600 + 9 * 60 + 59) * 1000,
      want: "3h 09m",
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(formatShort(tc.ms), tc.want);
    });
  }
});
