import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { err, type Result } from "neverthrow";
import type { DecodeError } from "../../../src/adapters/tock-cli/json-decoder.ts";
import { activityList, reminderList } from "../../../src/adapters/tock-cli/tock-json.ts";
import { REMINDER_STATUSES } from "../../../src/core/models/reminder.ts";

describe("activityList", () => {
  const cases: { name: string; json: unknown; want: Result<unknown, DecodeError> }[] = [
    {
      name: "a bad time, with the path to it",
      json: [{ project: "p", description: "d", start_time: "yesterday" }],
      want: err({ path: "$[0].start_time", expected: "an ISO 8601 time" }),
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(activityList(tc.json, "$"), tc.want);
    });
  }
});

describe("reminderList", () => {
  const cases: { name: string; json: unknown; want: Result<unknown, DecodeError> }[] = [
    {
      name: "a status tock doesn't have, with the ones it has",
      json: [{ id: 1, title: "x", due: "2026-12-02T10:00:00Z", status: "later" }],
      want: err({ path: "$[0].status", expected: `one of ${REMINDER_STATUSES.join(", ")}` }),
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(reminderList(tc.json, "$"), tc.want);
    });
  }
});
