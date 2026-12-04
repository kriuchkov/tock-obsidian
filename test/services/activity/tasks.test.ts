import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { setImmediate as settle } from "node:timers/promises";
import { err, errAsync, ok, okAsync, type Result } from "neverthrow";
import { tockError, type TockError } from "../../../src/core/errors/errors.ts";
import type { Activity } from "../../../src/core/models/activity.ts";
import type { StartRequest } from "../../../src/core/models/start-request.ts";
import type { TaskLineView, TaskLink, TaskToggle } from "../../../src/core/models/tasks.ts";
import type { TrackerState } from "../../../src/core/models/tracking.ts";
import type {
  ActivityResolver,
  NotesRepository,
  RandomProvider,
} from "../../../src/core/ports/ports.ts";
import { TaskTimes } from "../../../src/services/activity/task-times.ts";
import { TaskTracking } from "../../../src/services/activity/tasks.ts";
import { LiveQueries } from "../../../src/services/live/live-query.ts";
import { CommandRunner } from "../../../src/services/shared/command-runner.ts";
import { Store } from "../../../src/services/shared/store.ts";
import { activity, at, sampleInfo, settings } from "../../support/builders.ts";
import { FakeTaskLine, FakeTime } from "../../support/fakes.ts";
import { mockOf, type Mocked } from "../../support/mocks.ts";

type Tracker = Mocked<ActivityResolver>;
type TrackerCall =
  readonly ["start", StartRequest] | readonly ["stop"] | readonly ["addNote", string];

const locked = tockError("failed", "locked");
const frontmatter: Partial<Record<string, Record<string, unknown>>> = {
  "Sprint.md": { "tock-project": "Backend" },
};

function arrange(running: Activity | null): {
  tracker: Tracker;
  tasks: TaskTracking;
  times: TaskTimes;
} {
  const tracker = mockOf<ActivityResolver>({
    state: new Store<TrackerState>({
      connection: { status: "connected", info: sampleInfo },
      running,
    }),
  });
  const notes = mockOf<NotesRepository>();
  notes.property.mock.mockImplementation((path, key) => frontmatter[path]?.[key]);
  notes.linktext.mock.mockImplementation((path) => path.replace(/\.md$/, ""));
  // A random source of 0 makes every new block id "tock-0000".
  const random = mockOf<RandomProvider>();
  random.next.mock.mockImplementation(() => 0);
  const time = new FakeTime();
  const times = new TaskTimes(tracker, new LiveQueries(new CommandRunner(time, 0).revision), time);
  return {
    tracker,
    tasks: new TaskTracking({ tracker, times, notes, settings: settings(), random }),
    times,
  };
}

function trackerCalls(tracker: Tracker): TrackerCall[] {
  return [
    ...tracker.start.mock.calls.map((call): TrackerCall => ["start", call.arguments[0]]),
    ...tracker.stop.mock.calls.map((): TrackerCall => ["stop"]),
    ...tracker.addNote.mock.calls.map((call): TrackerCall => ["addNote", call.arguments[0]]),
  ];
}

describe("TaskTracking.toggle", { concurrency: true }, () => {
  const started = activity({
    project: "Backend",
    description: "Pagination",
    tags: ["api"],
    notes: "[[Sprint#^tock-0000]]",
  });
  const stopped = { ...started, end: at("2026-12-02T14:00:00") };
  const pagination: StartRequest = {
    project: "Backend",
    description: "Pagination",
    tags: ["api"],
    note: "[[Sprint#^tock-0000]]",
    at: null,
  };
  const base = { note: "Sprint.md", running: null, setup: (): void => undefined, calls: [] };
  const cases: {
    name: string;
    note: string;
    line: string;
    running: Activity | null;
    setup: (tracker: Tracker) => void;
    want: Result<TaskToggle, TockError>;
    wantLine: string;
    calls: TrackerCall[];
  }[] = [
    {
      ...base,
      name: "an open task starts with its note's project, and its line gets the block the activity links",
      line: "- [ ] Pagination #api  ",
      setup: (tracker) => {
        tracker.start.mock.mockImplementation(() => okAsync(started));
      },
      want: ok({ kind: "started", activity: started }),
      wantLine: "- [ ] Pagination #api ^tock-0000",
      calls: [["start", pagination]],
    },
    {
      ...base,
      name: "the task whose activity runs stops it",
      line: "- [ ] Pagination ^tock-0000",
      running: started,
      setup: (tracker) => {
        tracker.stop.mock.mockImplementation(() => okAsync(stopped));
      },
      want: ok({ kind: "stopped", activity: stopped }),
      wantLine: "- [ ] Pagination ^tock-0000",
      calls: [["stop"]],
    },
    {
      ...base,
      name: "a note without a project opens the start form, filled in and linked",
      note: "Inbox.md",
      line: "- [ ] Pagination #api",
      want: ok({
        kind: "needs-form",
        form: {
          note: { project: null, link: "[[Inbox#^tock-0000]]" },
          linkNote: true,
          prefill: { description: "Pagination", tags: "api" },
        },
      }),
      wantLine: "- [ ] Pagination #api ^tock-0000",
    },
    {
      ...base,
      name: "a line that isn't a task is left alone",
      line: "- Pagination",
      want: ok({ kind: "not-a-task" }),
      wantLine: "- Pagination",
    },
    {
      ...base,
      name: "a task without text is left alone",
      line: "- [ ] #api",
      want: ok({ kind: "no-text" }),
      wantLine: "- [ ] #api",
    },
    {
      ...base,
      name: "tock fails to start",
      line: "- [ ] Pagination #api",
      setup: (tracker) => {
        tracker.start.mock.mockImplementation(() => errAsync(locked));
      },
      want: err(locked),
      wantLine: "- [ ] Pagination #api ^tock-0000",
      calls: [["start", pagination]],
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const { tracker, tasks } = arrange(tc.running);
      tc.setup(tracker);
      const line = new FakeTaskLine(tc.note, tc.line);
      assert.deepEqual(await tasks.toggle(line), tc.want);
      assert.equal(line.text, tc.wantLine);
      assert.deepEqual(trackerCalls(tracker), tc.calls);
    });
  }
});

describe("TaskTracking.linkToRunning", { concurrency: true }, () => {
  const running = activity();
  const noted = { ...running, notes: "[[Sprint#^tock-0000]]" };
  const base = { line: "- [ ] Review", running, setup: (): void => undefined, calls: [] };
  const cases: {
    name: string;
    line: string;
    running: Activity | null;
    setup: (tracker: Tracker) => void;
    want: Result<TaskLink, TockError>;
    wantLine: string;
    calls: TrackerCall[];
  }[] = [
    {
      ...base,
      name: "the task's block goes into the running activity's notes",
      setup: (tracker) => {
        tracker.addNote.mock.mockImplementation(() => okAsync(noted));
      },
      want: ok({ kind: "linked", activity: noted }),
      wantLine: "- [ ] Review ^tock-0000",
      calls: [["addNote", "[[Sprint#^tock-0000]]"]],
    },
    {
      ...base,
      name: "with nothing running the line stays as it is",
      running: null,
      want: ok({ kind: "nothing-running" }),
      wantLine: "- [ ] Review",
    },
    {
      ...base,
      name: "the activity stopped before the note reached it",
      setup: (tracker) => {
        tracker.addNote.mock.mockImplementation(() => okAsync(null));
      },
      want: ok({ kind: "nothing-running" }),
      wantLine: "- [ ] Review ^tock-0000",
      calls: [["addNote", "[[Sprint#^tock-0000]]"]],
    },
    {
      ...base,
      name: "a task without text is left alone",
      line: "- [ ] #api",
      want: ok({ kind: "no-text" }),
      wantLine: "- [ ] #api",
    },
    {
      ...base,
      name: "tock fails",
      setup: (tracker) => {
        tracker.addNote.mock.mockImplementation(() => errAsync(locked));
      },
      want: err(locked),
      wantLine: "- [ ] Review ^tock-0000",
      calls: [["addNote", "[[Sprint#^tock-0000]]"]],
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const { tracker, tasks } = arrange(tc.running);
      tc.setup(tracker);
      const line = new FakeTaskLine("Sprint.md", tc.line);
      assert.deepEqual(await tasks.linkToRunning(line), tc.want);
      assert.equal(line.text, tc.wantLine);
      assert.deepEqual(trackerCalls(tracker), tc.calls);
    });
  }
});

describe("TaskTracking.inspect", () => {
  const mine = activity({ notes: "[[Sprint#^tock-aaaa]]", start: at("2026-12-02T13:08:00") });
  const startButton = { button: "start", finishedMs: 0, since: null } as const;
  const cases: {
    name: string;
    line: string;
    running: Activity | null;
    want: Omit<TaskLineView, "task"> | null;
  }[] = [
    { name: "a line that isn't a task", line: "no task", running: null, want: null },
    {
      name: "with nothing running it offers a start",
      line: "- [ ] Review ^tock-aaaa",
      running: null,
      want: { canLink: false, controls: startButton },
    },
    {
      name: "its own activity runs: a stop, and no link",
      line: "- [ ] Review ^tock-aaaa",
      running: mine,
      want: {
        canLink: false,
        controls: { button: "stop", finishedMs: 0, since: mine.start },
      },
    },
    {
      name: "another activity runs: it can be linked",
      line: "- [ ] Other",
      running: mine,
      want: { canLink: true, controls: startButton },
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      const view = arrange(tc.running).tasks.inspect(tc.line);
      assert.deepEqual(
        view === null ? null : { canLink: view.canLink, controls: view.controls },
        tc.want,
      );
    });
  }
});

describe("TaskTracking.attachTimes", () => {
  test("attaching reads the log, into the times TaskTimes keeps", async () => {
    const { tracker, tasks, times } = arrange(null);
    tracker.report.mock.mockImplementation(() => okAsync([]));
    const detach = tasks.attachTimes();
    await settle();
    detach();
    assert.equal(tracker.report.mock.callCount(), 1);
    assert.equal(tasks.times, times.state);
  });
});

describe("TaskTracking.needsTimes", () => {
  const cases: { name: string; lines: string[]; want: boolean }[] = [
    {
      name: "a task with a block id needs them",
      lines: ["text", "- [ ] Review ^tock-aaaa"],
      want: true,
    },
    { name: "tasks without one don't", lines: ["- [ ] Review"], want: false },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(arrange(null).tasks.needsTimes(tc.lines), tc.want);
    });
  }
});
