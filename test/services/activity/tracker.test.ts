import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { setImmediate as settle } from "node:timers/promises";
import { err, ok, type Result, type ResultAsync } from "neverthrow";
import { tockError, type TockError } from "../../../src/core/errors/errors.ts";
import type { Activity } from "../../../src/core/models/activity.ts";
import type { StartRequest } from "../../../src/core/models/start-request.ts";
import type {
  RecentSnapshot,
  ReportFilter,
  TrackerState,
} from "../../../src/core/models/tracking.ts";
import { Tracker } from "../../../src/services/activity/tracker.ts";
import { CommandRunner } from "../../../src/services/shared/command-runner.ts";
import { activity, at, sampleInfo } from "../../support/builders.ts";
import { FakeGateway, FakeTime } from "../../support/fakes.ts";

const QUIET_MS = 1000;
const now = at("2026-12-02T14:32:00");
const request: StartRequest = {
  project: "tock",
  description: "Plugin",
  tags: ["obsidian"],
  note: "",
  at: null,
};
const started = activity({
  project: "tock",
  description: "Plugin",
  tags: ["obsidian"],
  start: now,
});
const elsewhere = activity();
const notFound = tockError("not-found", "missing");
const locked = tockError("failed", "locked");

function connectedWith(running: Activity | null): TrackerState {
  return { connection: { status: "connected", info: sampleInfo }, running };
}

/** A tracker over tock's log in memory, with the time and the command runner it shares. */
interface World {
  readonly time: FakeTime;
  readonly gateway: FakeGateway;
  readonly runner: CommandRunner;
  readonly tracker: Tracker;
}

async function arrange(connected: boolean): Promise<World> {
  const time = new FakeTime(now);
  const gateway = new FakeGateway(time);
  const runner = new CommandRunner(time, QUIET_MS);
  const tracker = new Tracker({ gateway, runner, time });
  if (connected) {
    await tracker.connect();
  }
  return { time, gateway, runner, tracker };
}

type Change = (tracker: Tracker) => ResultAsync<Activity | null, TockError>;

function changeTable(
  cases: {
    name: string;
    setup?: (world: World) => unknown;
    act: Change;
    want: Result<Activity | null, TockError>;
    state: TrackerState;
    calls: string[];
  }[],
): void {
  for (const tc of cases) {
    test(tc.name, async () => {
      const world = await arrange(true);
      await tc.setup?.(world);
      const before = world.gateway.calls.length;
      assert.deepEqual(await tc.act(world.tracker), tc.want);
      assert.deepEqual(world.tracker.state.get(), tc.state);
      assert.deepEqual(world.gateway.calls.slice(before), tc.calls);
    });
  }
}

describe("Tracker.connect", { concurrency: true }, () => {
  const cases: {
    name: string;
    setup: (gateway: FakeGateway) => void;
    want: TrackerState;
    calls: string[];
  }[] = [
    {
      name: "reads tock's settings and the running activity",
      setup: (gateway) => {
        gateway.running_ = elsewhere;
      },
      want: connectedWith(elsewhere),
      calls: ["info", "running"],
    },
    {
      name: "a tock without `config` connects without paths",
      setup: (gateway) => {
        gateway.info_ = err(tockError("unsupported", 'unknown command "config" for "tock"'));
      },
      want: { connection: { status: "connected", info: null }, running: null },
      calls: ["info", "running"],
    },
    {
      name: "a failure lands in the state",
      setup: (gateway) => {
        gateway.failure = notFound;
      },
      want: { connection: { status: "failed", error: notFound }, running: null },
      calls: ["info"],
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const { gateway, tracker } = await arrange(false);
      tc.setup(gateway);
      await tracker.connect();
      assert.deepEqual(tracker.state.get(), tc.want);
      assert.deepEqual(gateway.calls, tc.calls);
    });
  }
});

describe("Tracker.refresh", { concurrency: true }, () => {
  const cases: {
    name: string;
    connected: boolean;
    setup: (world: World) => unknown;
    want: TrackerState;
    calls: string[];
  }[] = [
    {
      name: "reads what runs now",
      connected: true,
      setup: ({ gateway }) => {
        gateway.running_ = elsewhere;
      },
      want: connectedWith(elsewhere),
      calls: ["running"],
    },
    {
      name: "a failed read lands in the state",
      connected: true,
      setup: ({ gateway }) => {
        gateway.failure = notFound;
      },
      want: { connection: { status: "failed", error: notFound }, running: null },
      calls: ["running"],
    },
    {
      name: "after a failed connect it connects again",
      connected: false,
      setup: async ({ gateway, tracker }) => {
        gateway.failure = notFound;
        await tracker.connect();
        gateway.failure = null;
      },
      want: connectedWith(null),
      calls: ["info", "running"],
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const world = await arrange(tc.connected);
      await tc.setup(world);
      const before = world.gateway.calls.length;
      await world.tracker.refresh();
      assert.deepEqual(world.tracker.state.get(), tc.want);
      assert.deepEqual(world.gateway.calls.slice(before), tc.calls);
    });
  }
});

describe("Tracker.start", { concurrency: true }, () => {
  const start: Change = (tracker) => tracker.start(request);
  changeTable([
    {
      name: "the new activity shows as running",
      act: start,
      want: ok(started),
      state: connectedWith(started),
      calls: ["start tock/Plugin"],
    },
    {
      name: "a failure keeps the state",
      setup: ({ gateway }) => {
        gateway.failure = locked;
      },
      act: start,
      want: err(locked),
      state: connectedWith(null),
      calls: ["start tock/Plugin"],
    },
  ]);
});

describe("Tracker.startAgain and continueLast", { concurrency: true }, () => {
  const again = activity({
    project: elsewhere.project,
    description: elsewhere.description,
    tags: elsewhere.tags,
    start: now,
  });
  const continued = activity({ start: now });
  changeTable([
    {
      name: "starting again takes the project, description and tags, from now",
      act: (tracker) => tracker.startAgain({ ...elsewhere, notes: "Draft" }),
      want: ok(again),
      state: connectedWith(again),
      calls: ["start Backend/API implementation"],
    },
    {
      name: "continuing the last activity shows it as running",
      act: (tracker) => tracker.continueLast(),
      want: ok(continued),
      state: connectedWith(continued),
      calls: ["continue"],
    },
  ]);
});

describe("Tracker.adopt", () => {
  test("an activity started elsewhere in the plugin shows as running, without asking tock", async () => {
    const { tracker, gateway } = await arrange(true);
    const before = gateway.calls.length;
    tracker.adopt(elsewhere);
    assert.deepEqual(tracker.state.get(), connectedWith(elsewhere));
    assert.equal(gateway.calls.length, before);
  });
});

describe("Tracker.stop", { concurrency: true }, () => {
  const stop: Change = (tracker) => tracker.stop();
  changeTable([
    {
      name: "stops what tock says runs, a start made elsewhere too",
      setup: ({ gateway }) => {
        gateway.running_ = elsewhere;
      },
      act: stop,
      want: ok({ ...elsewhere, end: now }),
      state: connectedWith(null),
      calls: ["running", "stop"],
    },
    {
      name: "with nothing running there is nothing to stop",
      act: stop,
      want: ok(null),
      state: connectedWith(null),
      calls: ["running"],
    },
  ]);
});

describe("Tracker.addNote and addTags", { concurrency: true }, () => {
  const startFirst = ({ tracker }: World): unknown => tracker.start(request);
  const noted = { ...started, notes: "[[Backend]]" };
  const tagged = { ...started, tags: ["obsidian", "review"] };
  changeTable([
    {
      name: "a note goes to the running activity",
      setup: startFirst,
      act: (tracker) => tracker.addNote("[[Backend]]"),
      want: ok(noted),
      state: connectedWith(noted),
      calls: ["running", "note [[Backend]]"],
    },
    {
      name: "tags join the running activity's own",
      setup: startFirst,
      act: (tracker) => tracker.addTags(["review"]),
      want: ok(tagged),
      state: connectedWith(tagged),
      calls: ["running", "tag review"],
    },
    {
      name: "with nothing running nothing changes",
      act: (tracker) => tracker.addNote("idle"),
      want: ok(null),
      state: connectedWith(null),
      calls: ["running"],
    },
  ]);
});

describe("Tracker.noteOn and tagOn", { concurrency: true }, () => {
  const standup = activity({
    description: "Standup",
    end: at("2026-12-02T09:15:00"),
    key: "2026-12-02-01",
  });
  const keyed = { ...started, key: "2026-12-02-02" };
  const keyedTagged = { ...keyed, tags: ["obsidian", "review"] };
  changeTable([
    {
      name: "a note by key reaches a logged activity and leaves the state alone",
      setup: ({ gateway }) => {
        gateway.activities_.push(standup);
      },
      act: (tracker) => tracker.noteOn("2026-12-02-01", "Confirmed"),
      want: ok({ ...standup, notes: "Confirmed" }),
      state: connectedWith(null),
      calls: ["note 2026-12-02-01 Confirmed"],
    },
    {
      name: "tags by key on the running activity keep it current",
      setup: async ({ gateway, tracker }) => {
        await tracker.start(request);
        gateway.activities_.push(keyed);
      },
      act: (tracker) => tracker.tagOn("2026-12-02-02", ["review"]),
      want: ok(keyedTagged),
      state: connectedWith(keyedTagged),
      calls: ["tag 2026-12-02-02 review"],
    },
    {
      name: "an unknown key fails",
      act: (tracker) => tracker.tagOn("2026-12-02-09", ["x"]),
      want: err(tockError("failed", "no activity 2026-12-02-09")),
      state: connectedWith(null),
      calls: ["tag 2026-12-02-09 x"],
    },
  ]);
});

describe("Tracker.report", { concurrency: true }, () => {
  const week: ReportFilter = {
    from: at("2026-11-30T09:00:00"),
    to: at("2026-12-06T18:00:00"),
    project: "",
    description: "",
  };
  const slow = tockError("timeout", "slow");
  const base = { firstFailure: null, between: (): void => undefined, want: [ok([]), ok([])] };
  const cases: {
    name: string;
    firstFailure: TockError | null;
    between: (runner: CommandRunner) => void;
    second: ReportFilter;
    want: Result<readonly Activity[], TockError>[];
    reads: number;
  }[] = [
    {
      ...base,
      name: "the same days are read once",
      second: { ...week, from: at("2026-11-30T00:00:00") },
      reads: 1,
    },
    {
      ...base,
      name: "another filter is another report",
      second: { ...week, project: "Backend" },
      reads: 2,
    },
    {
      ...base,
      name: "a data change reads again",
      between: (runner) => {
        runner.changed();
      },
      second: week,
      reads: 2,
    },
    {
      ...base,
      name: "a failed report isn't kept",
      firstFailure: slow,
      second: week,
      want: [err(slow), ok([])],
      reads: 2,
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const { gateway, runner, tracker } = await arrange(false);
      gateway.failure = tc.firstFailure;
      const first = await tracker.report(week);
      gateway.failure = null;
      tc.between(runner);
      const second = await tracker.report(tc.second);
      assert.deepEqual([first, second], tc.want);
      assert.equal(gateway.calls.length, tc.reads);
    });
  }
});

describe("Tracker.recent", { concurrency: true }, () => {
  const standups = [
    activity({
      description: "Standup",
      start: at("2026-12-01T09:00:00"),
      end: at("2026-12-01T09:15:00"),
    }),
    activity({
      description: "Standup",
      start: at("2026-12-02T09:00:00"),
      end: at("2026-12-02T09:15:00"),
    }),
  ];
  const cases: {
    name: string;
    failure: TockError | null;
    want: Result<RecentSnapshot, TockError>;
  }[] = [
    {
      name: "two weeks of work, repeats folded",
      failure: null,
      want: ok({
        work: [
          {
            project: "Backend",
            description: "Standup",
            tags: [],
            lastStart: at("2026-12-02T09:00:00"),
          },
        ],
        projects: ["Backend"],
        lastStoppedAt: at("2026-12-02T09:15:00"),
      }),
    },
    { name: "tock fails", failure: locked, want: err(locked) },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const { gateway, tracker } = await arrange(false);
      gateway.activities_ = [...standups];
      gateway.failure = tc.failure;
      assert.deepEqual(await tracker.recent(), tc.want);
      assert.deepEqual(gateway.calls, ["report 2026-11-18..2026-12-02"]);
    });
  }
});

describe("Tracker.notifyExternalChange", { concurrency: true }, () => {
  const cases: { name: string; wait: number; calls: string[] }[] = [
    { name: "right after the plugin's own command it is ignored", wait: 0, calls: [] },
    { name: "after the quiet time what runs is read again", wait: QUIET_MS, calls: ["running"] },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const { time, gateway, tracker } = await arrange(true);
      await tracker.start(request);
      const before = gateway.calls.length;
      time.advance(tc.wait);
      tracker.notifyExternalChange();
      await settle();
      assert.deepEqual(gateway.calls.slice(before), tc.calls);
    });
  }
});

describe("Tracker commands", { concurrency: true }, () => {
  const cases: { name: string; order: string[]; calls: string[] }[] = [
    {
      name: "run one at a time, in call order",
      order: ["start", "refresh", "stop"],
      calls: ["start tock/Plugin", "running", "running", "stop"],
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const { gateway, tracker } = await arrange(true);
      const before = gateway.calls.length;
      const order: string[] = [];
      await Promise.all([
        tracker.start(request).then(() => order.push("start")),
        tracker.refresh().then(() => order.push("refresh")),
        tracker.stop().then(() => order.push("stop")),
      ]);
      assert.deepEqual(order, tc.order);
      assert.deepEqual(gateway.calls.slice(before), tc.calls);
    });
  }
});

describe("Tracker data changes", { concurrency: true }, () => {
  const cases: {
    name: string;
    connected: boolean;
    act: (tracker: Tracker) => unknown;
    changes: number;
  }[] = [
    { name: "a connect is one", connected: false, act: (tracker) => tracker.connect(), changes: 1 },
    {
      name: "a write is one",
      connected: true,
      act: (tracker) => tracker.start(request),
      changes: 1,
    },
    { name: "a refresh is one", connected: true, act: (tracker) => tracker.refresh(), changes: 1 },
    {
      name: "a read is none",
      connected: true,
      act: (tracker) => tracker.report({ from: null, to: null, project: "", description: "" }),
      changes: 0,
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const { runner, tracker } = await arrange(tc.connected);
      const before = runner.revision.get();
      await tc.act(tracker);
      assert.equal(runner.revision.get() - before, tc.changes);
    });
  }
});
