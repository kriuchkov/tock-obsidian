import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { WatchTarget } from "../../../src/core/models/tock-info.ts";
import type { TrackerState } from "../../../src/core/models/tracking.ts";
import type {
  ActivityResolver,
  Disposable,
  FileWatchGateway,
} from "../../../src/core/ports/ports.ts";
import {
  AutoRefresh,
  type RefreshPlan,
  SAFETY_POLL_MS,
} from "../../../src/services/session/auto-refresh.ts";
import { Store } from "../../../src/services/shared/store.ts";
import { activity, sampleInfo } from "../../support/builders.ts";
import { FakeTime } from "../../support/fakes.ts";
import { mockOf, type Mocked } from "../../support/mocks.ts";

/** AutoRefresh with its ports, as a row drives and reads them. */
interface Harness {
  readonly refresh: AutoRefresh;
  readonly target: Mocked<ActivityResolver>;
  readonly watcher: Mocked<FileWatchGateway>;
  readonly time: FakeTime;
  readonly state: Store<TrackerState>;
  watching(): (readonly WatchTarget[])[];
}

const connecting: TrackerState = { connection: { status: "connecting" }, running: null };
const connected: TrackerState = {
  connection: { status: "connected", info: sampleInfo },
  running: null,
};
const watch: RefreshPlan = { mode: "watch", pollSeconds: 30 };
const poll: RefreshPlan = { mode: "poll", pollSeconds: 30 };

function harness(plan: RefreshPlan): Harness {
  const state = new Store<TrackerState>(connecting);
  const target = mockOf<ActivityResolver>({ state });
  target.refresh.mock.mockImplementation(() => Promise.resolve());
  target.notifyExternalChange.mock.mockImplementation(() => undefined);
  const watcher = mockOf<FileWatchGateway>();
  const watches: { targets: readonly WatchTarget[]; stop: Mocked<Disposable> }[] = [];
  watcher.watch.mock.mockImplementation((targets) => {
    const stop = mockOf<Disposable>();
    stop.dispose.mock.mockImplementation(() => undefined);
    watches.push({ targets, stop });
    return stop;
  });
  const time = new FakeTime();
  const refresh = new AutoRefresh({ target, watcher, time }, plan);
  refresh.start();
  return {
    refresh,
    target,
    watcher,
    time,
    state,
    watching: () =>
      watches
        .filter((each) => each.stop.dispose.mock.callCount() === 0)
        .map((each) => each.targets),
  };
}

describe("AutoRefresh.start", () => {
  const cases: { name: string; start: boolean; timers: number[] }[] = [
    { name: "nothing polls or watches before start", start: false, timers: [] },
    { name: "start polls until tock reports its paths", start: true, timers: [30_000] },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      const time = new FakeTime();
      const target = mockOf<ActivityResolver>({ state: new Store<TrackerState>(connecting) });
      const refresh = new AutoRefresh({ target, watcher: mockOf<FileWatchGateway>(), time }, watch);
      if (tc.start) {
        refresh.start();
      }
      assert.deepEqual(
        time.active().map((timer) => timer.ms),
        tc.timers,
      );
    });
  }
});

describe("AutoRefresh follows tock's connection", () => {
  const cases: {
    name: string;
    plan: RefreshPlan;
    states: TrackerState[];
    watching: number[];
    timers: number[];
    watches: number;
  }[] = [
    {
      name: "polls until tock reports its paths",
      plan: watch,
      states: [],
      watching: [],
      timers: [30_000],
      watches: 0,
    },
    {
      name: "watches tock's files once connected, with a slow safety poll",
      plan: watch,
      states: [connected],
      watching: [3],
      timers: [SAFETY_POLL_MS],
      watches: 1,
    },
    {
      name: "a tock that doesn't report its paths is polled",
      plan: watch,
      states: [{ connection: { status: "connected", info: null }, running: null }],
      watching: [],
      timers: [30_000],
      watches: 0,
    },
    {
      name: "a running activity changing doesn't restart the watch",
      plan: watch,
      states: [connected, { ...connected, running: activity() }],
      watching: [3],
      timers: [SAFETY_POLL_MS],
      watches: 1,
    },
    {
      name: "poll mode never watches",
      plan: poll,
      states: [connected],
      watching: [],
      timers: [30_000],
      watches: 0,
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      const h = harness(tc.plan);
      tc.states.forEach((state) => {
        h.state.set(state);
      });
      assert.deepEqual(
        h.watching().map((targets) => targets.length),
        tc.watching,
      );
      assert.deepEqual(
        h.time.active().map((timer) => timer.ms),
        tc.timers,
      );
      assert.equal(h.watcher.watch.mock.callCount(), tc.watches);
    });
  }
});

describe("AutoRefresh on an event", () => {
  const cases: {
    name: string;
    plan: RefreshPlan;
    fire: (h: Harness) => void;
    refreshes: number;
    changes: number;
  }[] = [
    {
      name: "a file event is a change from outside",
      plan: watch,
      fire: (h) => {
        h.watcher.watch.mock.calls[0]?.arguments[1]();
      },
      refreshes: 0,
      changes: 1,
    },
    {
      name: "the safety poll refreshes",
      plan: watch,
      fire: (h) => {
        h.time.active()[0]?.task();
      },
      refreshes: 1,
      changes: 0,
    },
    {
      name: "a poll refreshes",
      plan: poll,
      fire: (h) => {
        h.time.active()[0]?.task();
      },
      refreshes: 1,
      changes: 0,
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      const h = harness(tc.plan);
      h.state.set(connected);
      tc.fire(h);
      assert.equal(h.target.refresh.mock.callCount(), tc.refreshes);
      assert.equal(h.target.notifyExternalChange.mock.callCount(), tc.changes);
    });
  }
});

describe("AutoRefresh.setPlan", () => {
  const cases: {
    name: string;
    from: RefreshPlan;
    to: RefreshPlan;
    watching: number[];
    timers: number[];
  }[] = [
    {
      name: "from watching to polling: the watch stops, the poll runs at the new rate",
      from: watch,
      to: { mode: "poll", pollSeconds: 10 },
      watching: [],
      timers: [10_000],
    },
    {
      name: "from polling to watching: tock's files are watched",
      from: poll,
      to: watch,
      watching: [3],
      timers: [SAFETY_POLL_MS],
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      const h = harness(tc.from);
      h.state.set(connected);
      h.refresh.setPlan(tc.to);
      assert.deepEqual(
        h.watching().map((targets) => targets.length),
        tc.watching,
      );
      assert.deepEqual(
        h.time.active().map((timer) => timer.ms),
        tc.timers,
      );
    });
  }
});

describe("AutoRefresh.dispose", () => {
  test("stops everything, and a later connect starts nothing", () => {
    const h = harness(watch);
    h.state.set(connected);
    h.refresh.dispose();
    h.state.set({ ...connected, connection: { status: "connected", info: { ...sampleInfo } } });
    assert.deepEqual(h.watching(), []);
    assert.deepEqual(h.time.active(), []);
    assert.equal(h.watcher.watch.mock.callCount(), 1);
  });
});
