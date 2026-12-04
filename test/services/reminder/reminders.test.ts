import assert from "node:assert/strict";
import { describe, mock, test } from "node:test";
import { err, ok, type Result, type ResultAsync } from "neverthrow";
import { tockError, type TockError, type TockErrorKind } from "../../../src/core/errors/errors.ts";
import type {
  OccurrenceRef,
  ReminderAlert,
  ReminderOccurrence,
  ReminderStatus,
} from "../../../src/core/models/reminder.ts";
import type { NoticeMode } from "../../../src/core/models/settings.ts";
import type { ActivityResolver } from "../../../src/core/ports/ports.ts";
import { Reminders } from "../../../src/services/reminder/reminders.ts";
import { CommandRunner } from "../../../src/services/shared/command-runner.ts";
import { alert, at, occurrence } from "../../support/builders.ts";
import { FakeGateway, FakeReminderGateway, FakeTime } from "../../support/fakes.ts";
import { mockOf, type Mocked } from "../../support/mocks.ts";

/** Reminders over tock's reminders and log in memory, with the tracker it hands starts to. */
interface Harness {
  readonly reminders: Reminders;
  readonly gateway: FakeReminderGateway;
  readonly log: FakeGateway;
  readonly runner: CommandRunner;
  readonly tracker: Mocked<ActivityResolver>;
  readonly time: FakeTime;
}

function harness(): Harness {
  const time = new FakeTime(at("2026-12-02T10:01:00"));
  const log = new FakeGateway(time);
  const gateway = new FakeReminderGateway(log);
  const runner = new CommandRunner(time, 0);
  const tracker = mockOf<ActivityResolver>();
  tracker.adopt.mock.mockImplementation(() => undefined);
  return {
    reminders: new Reminders({ gateway, runner, tracker, time }),
    gateway,
    log,
    runner,
    tracker,
    time,
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const noAlerts = tockError("unsupported", "unknown flag: --json");
const noTray = tockError("unsupported", 'unknown command "status" for "tock tray"');

describe("Reminders.due", { concurrency: true }, () => {
  const cases: {
    name: string;
    mode: NoticeMode;
    setup?: (h: Harness) => Promise<void>;
    alerts: Result<ReminderAlert[], TockError>;
    tray?: Result<boolean, TockError>;
    want: Result<string[], TockErrorKind>;
    calls: string[];
    supported: boolean | null;
  }[] = [
    {
      name: "every alert due, the first time",
      mode: "always",
      alerts: ok([alert("1@1"), alert("1@2")]),
      want: ok(["1@1", "1@2"]),
      calls: ["alerts"],
      supported: true,
    },
    {
      name: "an alert shown already isn't shown again",
      mode: "always",
      setup: async (h) => {
        h.gateway.alerts_ = ok([alert("1@1"), alert("1@2")]);
        await h.reminders.due("always");
      },
      alerts: ok([alert("1@2"), alert("1@3")]),
      want: ok(["1@3"]),
      calls: ["alerts"],
      supported: true,
    },
    {
      name: "an alert shown over a day ago shows again",
      mode: "always",
      setup: async (h) => {
        h.gateway.alerts_ = ok([alert("1@1")]);
        await h.reminders.due("always");
        h.time.advance(DAY_MS + 60 * 60 * 1000);
      },
      alerts: ok([alert("1@1")]),
      want: ok(["1@1"]),
      calls: ["alerts"],
      supported: true,
    },
    {
      name: "no-tray mode leaves alerts to a running menu bar app",
      mode: "no-tray",
      alerts: ok([alert("1@1")]),
      tray: ok(true),
      want: ok([]),
      calls: ["tray"],
      supported: null,
    },
    {
      name: "no-tray mode shows them while the menu bar app is off",
      mode: "no-tray",
      alerts: ok([alert("1@1")]),
      tray: ok(false),
      want: ok(["1@1"]),
      calls: ["tray", "alerts"],
      supported: true,
    },
    {
      name: "a tock without `tray status` has no menu bar app",
      mode: "no-tray",
      alerts: ok([alert("1@1")]),
      tray: err(noTray),
      want: ok(["1@1"]),
      calls: ["tray", "alerts"],
      supported: true,
    },
    {
      name: "never asks nothing",
      mode: "never",
      alerts: ok([alert("1@1")]),
      want: ok([]),
      calls: [],
      supported: null,
    },
    {
      name: "a tock without `remind alerts` has none",
      mode: "always",
      alerts: err(noAlerts),
      want: ok([]),
      calls: ["alerts"],
      supported: false,
    },
    {
      name: "a tock without `remind alerts` is asked once",
      mode: "always",
      setup: async (h) => {
        h.gateway.alerts_ = err(noAlerts);
        await h.reminders.due("always");
      },
      alerts: err(noAlerts),
      want: ok([]),
      calls: [],
      supported: false,
    },
    {
      name: "other failures reach the caller",
      mode: "always",
      alerts: err(tockError("timeout", "slow")),
      want: err("timeout"),
      calls: ["alerts"],
      supported: null,
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const h = harness();
      await tc.setup?.(h);
      const before = h.gateway.calls.length;
      h.gateway.alerts_ = tc.alerts;
      h.gateway.tray = tc.tray ?? ok(false);
      const due = await h.reminders.due(tc.mode);
      assert.deepEqual(
        due.map((alerts) => alerts.map((each) => each.key)).mapErr((error) => error.kind),
        tc.want,
      );
      assert.deepEqual(h.gateway.calls.slice(before), tc.calls);
      assert.equal(h.reminders.alertsSupported, tc.supported);
    });
  }
});

describe("Reminders.start", { concurrency: true }, () => {
  const standup: OccurrenceRef = {
    id: 1,
    day: "2026-12-02",
    title: "Standup",
    project: "Meetings",
  };
  const cases: {
    name: string;
    ref: OccurrenceRef;
    setup?: (h: Harness) => void;
    answer?: string | null;
    want: Result<string | null, TockErrorKind>;
    calls: string[];
  }[] = [
    {
      name: "a reminder with a project starts at once, and the tracker adopts it without a re-read",
      ref: standup,
      want: ok("Meetings"),
      calls: ["start 1 2026-12-02"],
    },
    {
      name: "a reminder without a project starts with the one the user gives",
      ref: { ...standup, project: "" },
      answer: " Team ",
      want: ok("Team"),
      calls: ["start 1 2026-12-02 Team"],
    },
    {
      name: "closing the project prompt starts nothing",
      ref: { ...standup, project: "" },
      answer: null,
      want: ok(null),
      calls: [],
    },
    {
      name: "a blank project starts nothing",
      ref: { ...standup, project: "" },
      answer: "  ",
      want: ok(null),
      calls: [],
    },
    {
      name: "an alert looks its reminder up to learn its project",
      ref: { ...standup, project: null },
      setup: (h) => {
        h.gateway.occurrences = [
          occurrence({ id: 1, due: at("2026-12-02T10:00:00"), project: "Meetings" }),
        ];
      },
      want: ok("Meetings"),
      calls: ["list default", "start 1 2026-12-02"],
    },
    {
      name: "an alert whose reminder isn't listed any more starts with tock's own choice",
      ref: { ...standup, project: null },
      want: ok("Meetings"),
      calls: ["list default", "start 1 2026-12-02"],
    },
    {
      name: "an alert whose reminder has no project asks for one",
      ref: { ...standup, project: null },
      setup: (h) => {
        h.gateway.occurrences = [
          occurrence({ id: 1, due: at("2026-12-02T10:00:00"), project: "" }),
        ];
      },
      answer: "Team",
      want: ok("Team"),
      calls: ["list default", "start 1 2026-12-02 Team"],
    },
    {
      name: "a failed start reaches the caller, and nothing is adopted",
      ref: standup,
      setup: (h) => {
        h.log.failure = tockError("failed", "locked");
      },
      want: err("failed"),
      calls: ["start 1 2026-12-02"],
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const h = harness();
      tc.setup?.(h);
      const askProject = mock.fn(() => Promise.resolve(tc.answer ?? null));
      const started = await h.reminders.start(tc.ref, askProject);
      assert.deepEqual(
        started.map((activity) => activity?.project ?? null).mapErr((error) => error.kind),
        tc.want,
      );
      assert.deepEqual(h.gateway.calls, tc.calls);
      assert.equal(askProject.mock.callCount(), tc.answer === undefined ? 0 : 1);
      const adopted = started.isOk() && started.value !== null ? [started.value] : [];
      assert.deepEqual(
        h.tracker.adopt.mock.calls.map((call) => call.arguments[0]),
        adopted,
      );
      assert.ok(!h.log.calls.includes("running"), "the started activity isn't read again");
      assert.equal(h.runner.revision.get(), adopted.length, "a start is a change to the data");
    });
  }
});

describe("Reminders.done and snooze", { concurrency: true }, () => {
  const cases: {
    name: string;
    call: (reminders: Reminders) => ResultAsync<ReminderOccurrence, TockError>;
    status: ReminderStatus;
    calls: string[];
  }[] = [
    {
      name: "done marks the occurrence of that day",
      call: (reminders) => reminders.done(3, "2026-12-02"),
      status: "done",
      calls: ["done 3 2026-12-02"],
    },
    {
      name: "snooze puts it off",
      call: (reminders) => reminders.snooze(3, "2026-12-02"),
      status: "snoozed",
      calls: ["snooze 3 2026-12-02"],
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const h = harness();
      const changed = await tc.call(h.reminders);
      assert.deepEqual(changed, ok(occurrence({ id: 3, status: tc.status })));
      assert.deepEqual(h.gateway.calls, tc.calls);
      assert.equal(h.runner.revision.get(), 1, "a change to the data");
    });
  }
});
