import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  DEFAULT_SETTINGS,
  clampPollSeconds,
  normalizeSettings,
  type Settings,
} from "../../../src/core/models/settings.ts";

describe("normalizeSettings", () => {
  const valid: Settings = {
    tockPath: "/usr/local/bin/tock",
    refreshMode: "poll",
    pollSeconds: 12,
    showStatusBar: false,
    projectProperty: "project",
    linkActiveNote: false,
    taskButtons: false,
    reminderNotices: "never",
  };
  const cases: { name: string; raw: unknown; want: Settings }[] = [
    { name: "nothing stored yet", raw: null, want: DEFAULT_SETTINGS },
    { name: "not an object", raw: [1, 2], want: DEFAULT_SETTINGS },
    {
      name: "bad values and unknown keys",
      raw: { refreshMode: "sometimes", showStatusBar: "yes", projectProperty: "  ", stale: true },
      want: DEFAULT_SETTINGS,
    },
    {
      name: "valid values are kept, trimmed",
      raw: { ...valid, tockPath: " /usr/local/bin/tock " },
      want: valid,
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(normalizeSettings(tc.raw), tc.want);
    });
  }
});

describe("clampPollSeconds", () => {
  const cases: { name: string; value: unknown; want: number }[] = [
    { name: "below the minimum, as text", value: "2", want: 5 },
    { name: "above the maximum", value: 99999, want: 3600 },
    { name: "rounded", value: 12.6, want: 13 },
    { name: "not a number", value: "soon", want: DEFAULT_SETTINGS.pollSeconds },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(clampPollSeconds(tc.value), tc.want);
    });
  }
});
