import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { setImmediate as settle } from "node:timers/promises";
import { err, ok, ResultAsync, type Result } from "neverthrow";
import { tockError, type TockError } from "../../../src/core/errors/errors.ts";
import type { Activity } from "../../../src/core/models/activity.ts";
import type { ActivityResolver } from "../../../src/core/ports/ports.ts";
import { TaskTimes } from "../../../src/services/activity/task-times.ts";
import { LiveQueries } from "../../../src/services/live/live-query.ts";
import { CommandRunner } from "../../../src/services/shared/command-runner.ts";
import { activity, at } from "../../support/builders.ts";
import { FakeTime } from "../../support/fakes.ts";
import { mockOf } from "../../support/mocks.ts";

const wholeLog = { from: null, to: null, project: "", description: "" };
const logged = [
  activity({
    notes: "[[Backend#^tock-aaaa]]",
    start: at("2026-12-02T09:00:00"),
    end: at("2026-12-02T09:45:00"),
  }),
];
const counted = new Map([["tock-aaaa", 45 * 60_000]]);

describe("TaskTimes.attach", { concurrency: true }, () => {
  const base = { report: ok(logged), detach: [], changes: 0 };
  const cases: {
    name: string;
    report: Result<Activity[], TockError>;
    attach: number;
    detach: readonly number[];
    changes: number;
    reads: number;
    want: ReadonlyMap<string, number>;
  }[] = [
    {
      ...base,
      name: "the first to attach reads the whole log",
      attach: 1,
      reads: 1,
      want: counted,
    },
    { ...base, name: "a second user shares that read", attach: 2, reads: 1, want: counted },
    {
      ...base,
      name: "each data change reads again",
      attach: 1,
      changes: 1,
      reads: 2,
      want: counted,
    },
    {
      ...base,
      name: "one user detaching twice leaves the other reading",
      attach: 2,
      detach: [0, 0],
      changes: 1,
      reads: 2,
      want: counted,
    },
    {
      ...base,
      name: "the last to detach stops the reads, and drops the one under way",
      attach: 2,
      detach: [0, 1],
      changes: 1,
      reads: 1,
      want: new Map(),
    },
    {
      ...base,
      name: "nobody attached reads nothing",
      attach: 0,
      changes: 1,
      reads: 0,
      want: new Map(),
    },
    {
      ...base,
      name: "a failed read keeps the times there were",
      report: err(tockError("timeout", "slow")),
      attach: 1,
      reads: 1,
      want: new Map(),
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const tracker = mockOf<ActivityResolver>();
      tracker.report.mock.mockImplementation(() => new ResultAsync(Promise.resolve(tc.report)));
      const time = new FakeTime();
      const runner = new CommandRunner(time, 0);
      const times = new TaskTimes(tracker, new LiveQueries(runner.revision), time);

      const detach = Array.from({ length: tc.attach }, () => times.attach());
      for (const user of tc.detach) {
        detach[user]?.();
      }
      for (let change = 0; change < tc.changes; change++) {
        runner.changed();
      }
      await settle();

      assert.deepEqual(
        tracker.report.mock.calls.map((call) => call.arguments[0]),
        Array.from({ length: tc.reads }, () => wholeLog),
      );
      assert.deepEqual(times.state.get(), tc.want);
    });
  }
});
