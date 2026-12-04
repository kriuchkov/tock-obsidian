import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { setImmediate as settle } from "node:timers/promises";
import { err, ok, ResultAsync, type Result } from "neverthrow";
import { tockError, type TockError } from "../../../src/core/errors/errors.ts";
import type { ReminderAlert } from "../../../src/core/models/reminder.ts";
import type { Connection, TrackerState } from "../../../src/core/models/tracking.ts";
import type {
  ActivityResolver,
  ReminderNotifier,
  ReminderResolver,
} from "../../../src/core/ports/ports.ts";
import { ALERT_POLL_MS, ReminderNotices } from "../../../src/services/reminder/notices.ts";
import { Store } from "../../../src/services/shared/store.ts";
import { alert, sampleInfo, settings } from "../../support/builders.ts";
import { FakeTime } from "../../support/fakes.ts";
import { mockOf, type Mocked } from "../../support/mocks.ts";

/** ReminderNotices with its ports, as a row drives and reads them. */
interface Harness {
  readonly notices: ReminderNotices;
  readonly time: FakeTime;
  readonly reminders: Mocked<ReminderResolver>;
  readonly notifier: Mocked<ReminderNotifier>;
  connect(connection: Connection): void;
}

const connected: Connection = { status: "connected", info: sampleInfo };
const connecting: Connection = { status: "connecting" };

function harness(due: Result<ReminderAlert[], TockError>): Harness {
  const state = new Store<TrackerState>({ connection: connecting, running: null });
  const reminders = mockOf<ReminderResolver>();
  reminders.due.mock.mockImplementation(() => new ResultAsync(Promise.resolve(due)));
  const notifier = mockOf<ReminderNotifier>();
  notifier.notify.mock.mockImplementation(() => undefined);
  const time = new FakeTime();
  const notices = new ReminderNotices({
    reminders,
    tracker: mockOf<ActivityResolver>({ state }),
    settings: settings({ reminderNotices: "no-tray" }),
    notifier,
    time,
  });
  notices.start();
  return {
    notices,
    time,
    reminders,
    notifier,
    connect: (connection) => {
      state.set({ connection, running: null });
    },
  };
}

describe("ReminderNotices.check", { concurrency: true }, () => {
  const cases: { name: string; due: Result<ReminderAlert[], TockError>; shown: ReminderAlert[] }[] =
    [
      {
        name: "shows each alert that is due",
        due: ok([alert("a"), alert("b")]),
        shown: [alert("a"), alert("b")],
      },
      { name: "nothing due, nothing shown", due: ok([]), shown: [] },
      {
        name: "a failing tock shows nothing and throws nothing",
        due: err(tockError("timeout", "slow")),
        shown: [],
      },
    ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const { notices, reminders, notifier } = harness(tc.due);
      await notices.check();
      assert.deepEqual(
        reminders.due.mock.calls.map((call) => call.arguments),
        [["no-tray"]],
      );
      assert.deepEqual(
        notifier.notify.mock.calls.map((call) => call.arguments[0]),
        tc.shown,
      );
    });
  }
});

describe("ReminderNotices.start", { concurrency: true }, () => {
  const cases: { name: string; start: boolean; checks: number; timers: number[] }[] = [
    {
      name: "no timer and no check before start, though tock is connected",
      start: false,
      checks: 0,
      timers: [],
    },
    {
      name: "start schedules the minute and checks the connected tock at once",
      start: true,
      checks: 1,
      timers: [ALERT_POLL_MS],
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const time = new FakeTime();
      const reminders = mockOf<ReminderResolver>();
      reminders.due.mock.mockImplementation(() => new ResultAsync(Promise.resolve(ok([]))));
      const notices = new ReminderNotices({
        reminders,
        tracker: mockOf<ActivityResolver>({
          state: new Store<TrackerState>({ connection: connected, running: null }),
        }),
        settings: settings(),
        notifier: mockOf<ReminderNotifier>(),
        time,
      });
      if (tc.start) {
        notices.start();
      }
      await settle();
      assert.equal(reminders.due.mock.callCount(), tc.checks);
      assert.deepEqual(
        time.active().map((timer) => timer.ms),
        tc.timers,
      );
    });
  }
});

describe("ReminderNotices checks", { concurrency: true }, () => {
  const minute = [ALERT_POLL_MS];
  const cases: { name: string; trigger: (h: Harness) => void; checks: number; timers: number[] }[] =
    [
      { name: "nothing yet, no check", trigger: () => undefined, checks: 0, timers: minute },
      {
        name: "each minute",
        trigger: (h) => {
          h.time.active()[0]?.task();
        },
        checks: 1,
        timers: minute,
      },
      {
        name: "as tock connects",
        trigger: (h) => {
          h.connect(connected);
        },
        checks: 1,
        timers: minute,
      },
      {
        name: "once per connect, however often the state changes",
        trigger: (h) => {
          h.connect(connected);
          h.connect({ ...connected });
        },
        checks: 1,
        timers: minute,
      },
      {
        name: "again after a reconnect",
        trigger: (h) => {
          h.connect(connected);
          h.connect(connecting);
          h.connect(connected);
        },
        checks: 2,
        timers: minute,
      },
      {
        name: "none after dispose",
        trigger: (h) => {
          h.notices.dispose();
          h.connect(connected);
        },
        checks: 0,
        timers: [],
      },
    ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const h = harness(ok([]));
      tc.trigger(h);
      await settle();
      assert.equal(h.reminders.due.mock.callCount(), tc.checks);
      assert.deepEqual(
        h.time.active().map((timer) => timer.ms),
        tc.timers,
      );
    });
  }
});
