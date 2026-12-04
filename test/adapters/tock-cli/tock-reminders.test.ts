import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ok } from "neverthrow";
import type { ProcessRunner } from "../../../src/adapters/tock-cli/process-runner.ts";
import { TockReminders } from "../../../src/adapters/tock-cli/tock-reminders.ts";
import type {
  ReminderAlert,
  ReminderOccurrence,
  ReminderPeriod,
} from "../../../src/core/models/reminder.ts";
import { activity, at, occurrence } from "../../support/builders.ts";
import { argv, runnerPrinting } from "../../support/process.ts";

// Shaped like tock's output: omitted empty fields, RFC 3339 with the local offset.
const LIST = `[
  {"id": 3, "title": "Team sync", "project": "Work", "due": "2026-12-02T14:10:00+03:00", "every": "weekly on Wed", "status": "pending"},
  {"id": 4, "title": "Pay rent", "due": "2026-12-01T00:00:00+03:00", "all_day": true, "status": "overdue", "tags": ["home"], "notes": "IBAN"}
]`;
const sync = occurrence({
  id: 3,
  title: "Team sync",
  project: "Work",
  due: at("2026-12-02T11:10:00Z"),
  every: "weekly on Wed",
});
const rent = occurrence({
  id: 4,
  title: "Pay rent",
  project: "",
  due: at("2026-11-30T21:00:00Z"),
  allDay: true,
  status: "overdue",
  tags: ["home"],
  notes: "IBAN",
});

const SNOOZED =
  '{"id": 3, "title": "Team sync", "due": "2026-12-02T14:10:00+03:00", "status": "snoozed"}';
const snoozed = occurrence({
  id: 3,
  title: "Team sync",
  project: "",
  due: at("2026-12-02T11:10:00Z"),
  status: "snoozed",
});

function remindersOver(runner: ProcessRunner): TockReminders {
  return new TockReminders({ runner, binary: () => "/opt/homebrew/bin/tock" });
}

describe("TockReminders.list", { concurrency: true }, () => {
  const cases: {
    name: string;
    period: ReminderPeriod;
    printed: string;
    want: ReminderOccurrence[];
    argv: string[];
  }[] = [
    {
      name: "the default period is tock's own",
      period: "default",
      printed: LIST,
      want: [sync, rent],
      argv: ["remind", "list", "--json"],
    },
    {
      name: "another period is its flag; null is none",
      period: "overdue",
      printed: "null",
      want: [],
      argv: ["remind", "list", "--json", "--overdue"],
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const runner = runnerPrinting(tc.printed);
      assert.deepEqual(await remindersOver(runner).list(tc.period), ok(tc.want));
      assert.deepEqual(argv(runner), [tc.argv]);
    });
  }
});

describe("TockReminders.done", { concurrency: true }, () => {
  const cases: { name: string; id: number; day: string; argv: string[] }[] = [
    {
      name: "one occurrence, picked by its day",
      id: 3,
      day: "2026-12-02",
      argv: ["remind", "done", "--json", "--date=2026-12-02", "3"],
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const runner = runnerPrinting(SNOOZED);
      assert.deepEqual(await remindersOver(runner).done(tc.id, tc.day), ok(snoozed));
      assert.deepEqual(argv(runner), [tc.argv]);
    });
  }
});

describe("TockReminders.snooze", { concurrency: true }, () => {
  const cases: { name: string; id: number; day: string; argv: string[] }[] = [
    {
      name: "one occurrence, picked by its day",
      id: 3,
      day: "2026-12-02",
      argv: ["remind", "snooze", "--json", "--date=2026-12-02", "3"],
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const runner = runnerPrinting(SNOOZED);
      assert.deepEqual(await remindersOver(runner).snooze(tc.id, tc.day), ok(snoozed));
      assert.deepEqual(argv(runner), [tc.argv]);
    });
  }
});

describe("TockReminders.start", { concurrency: true }, () => {
  const STARTED =
    '{"project":"Work","description":"Team sync","start_time":"2026-12-02T14:10:00+03:00"}';
  const started = activity({
    project: "Work",
    description: "Team sync",
    start: at("2026-12-02T11:10:00Z"),
  });
  const cases: { name: string; project: string | null; argv: string[] }[] = [
    {
      name: "with the reminder's own project",
      project: null,
      argv: ["remind", "start", "--json", "--date=2026-12-02", "3"],
    },
    {
      name: "with a project given; one that starts with a dash stays a value",
      project: "-ops",
      argv: ["remind", "start", "--json", "--project=-ops", "--date=2026-12-02", "3"],
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const runner = runnerPrinting(STARTED);
      assert.deepEqual(await remindersOver(runner).start(3, "2026-12-02", tc.project), ok(started));
      assert.deepEqual(argv(runner), [tc.argv]);
    });
  }
});

describe("TockReminders.alerts", { concurrency: true }, () => {
  const shown = {
    key: "2@2026-12-02@1796209260",
    id: 2,
    title: "Call bank",
    subtitle: "Due now",
    body: "14:01",
  };
  const cases: { name: string; printed: string; want: ReminderAlert[] }[] = [
    {
      name: "the alerts due now",
      printed: JSON.stringify([{ ...shown, date: "2026-12-02", at: "2026-12-02T14:01:00+03:00" }]),
      want: [{ ...shown, day: "2026-12-02" }],
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const runner = runnerPrinting(tc.printed);
      assert.deepEqual(await remindersOver(runner).alerts(), ok(tc.want));
      assert.deepEqual(argv(runner), [["remind", "alerts", "--json"]]);
    });
  }
});

describe("TockReminders.trayRunning", { concurrency: true }, () => {
  const cases: { name: string; printed: string; want: boolean }[] = [
    {
      name: "whether the menu bar app runs",
      printed: '{"enabled": true, "running": false}',
      want: false,
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const runner = runnerPrinting(tc.printed);
      assert.deepEqual(await remindersOver(runner).trayRunning(), ok(tc.want));
      assert.deepEqual(argv(runner), [["tray", "status", "--json"]]);
    });
  }
});
