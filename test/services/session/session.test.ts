import assert from "node:assert/strict";
import { describe, mock, test, type Mock } from "node:test";
import { setImmediate as settle } from "node:timers/promises";
import { tockError } from "../../../src/core/errors/errors.ts";
import { DEFAULT_SETTINGS, type Settings } from "../../../src/core/models/settings.ts";
import type { Connection, TrackerState } from "../../../src/core/models/tracking.ts";
import type { ActivityResolver, SettingsResolver } from "../../../src/core/ports/ports.ts";
import type { AutoRefresh, RefreshPlan } from "../../../src/services/session/auto-refresh.ts";
import { RECONNECT_DELAY_MS, Session } from "../../../src/services/session/session.ts";
import { Store } from "../../../src/services/shared/store.ts";
import { sampleInfo } from "../../support/builders.ts";
import { FakeTime } from "../../support/fakes.ts";
import { mockOf, type Mocked } from "../../support/mocks.ts";

/** Session with its ports, as a row drives and reads them. */
interface Harness {
  readonly session: Session;
  readonly settings: Mocked<SettingsResolver>;
  readonly tracker: Mocked<ActivityResolver>;
  readonly time: FakeTime;
  readonly unsubscribe: Mock<() => void>;
  plans(): RefreshPlan[];
  change(current: Partial<Settings>, previous: Partial<Settings>): void;
}

/** What one row's machine is like: the saved path, the one found, and the connection tock gives. */
interface World {
  readonly tockPath: string;
  readonly found?: string | null;
  readonly connection: Connection;
}

const connected: Connection = { status: "connected", info: sampleInfo };
const failed: Connection = { status: "failed", error: tockError("not-found", "gone") };
const homebrew = "/opt/homebrew/bin/tock";

function harness(world: World): Harness {
  const time = new FakeTime();
  let current: Settings = { ...DEFAULT_SETTINGS, tockPath: world.tockPath };
  const unsubscribe = mock.fn<() => void>(() => undefined);
  const settings = mockOf<SettingsResolver>();
  settings.get.mock.mockImplementation(() => current);
  settings.onChange.mock.mockImplementation(() => unsubscribe);
  const change = (next: Partial<Settings>, previous: Partial<Settings>): void => {
    current = { ...current, ...next };
    settings.onChange.mock.calls[0]?.arguments[0](current, { ...current, ...previous });
  };
  // As SettingsService does: a path found is saved, and the save is heard.
  settings.detectTock.mock.mockImplementation(() => {
    const found = world.found ?? null;
    if (found !== null) {
      change({ tockPath: found }, { tockPath: world.tockPath });
    }
    return Promise.resolve(found);
  });

  const state = new Store<TrackerState>({ connection: { status: "connecting" }, running: null });
  const tracker = mockOf<ActivityResolver>({ state });
  tracker.connect.mock.mockImplementation(() => {
    state.set({ connection: world.connection, running: null });
    return Promise.resolve();
  });

  const autoRefresh = mockOf<Pick<AutoRefresh, "setPlan">>();
  autoRefresh.setPlan.mock.mockImplementation(() => undefined);

  return {
    session: new Session({ settings, tracker, autoRefresh, time }),
    settings,
    tracker,
    time,
    unsubscribe,
    plans: () => autoRefresh.setPlan.mock.calls.map((call) => call.arguments[0]),
    change,
  };
}

describe("Session.start", { concurrency: true }, () => {
  const cases: { name: string; world: World; want: Connection; detects: number }[] = [
    {
      name: "the first run finds tock and connects once, without the reconnect its save asked for",
      world: { tockPath: "", found: homebrew, connection: connected },
      want: connected,
      detects: 1,
    },
    {
      name: "the first run without tock still connects, and says why it failed",
      world: { tockPath: "", found: null, connection: failed },
      want: failed,
      detects: 1,
    },
    {
      name: "a set path connects without looking for tock",
      world: { tockPath: "/usr/local/bin/tock", connection: connected },
      want: connected,
      detects: 0,
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const h = harness(tc.world);
      assert.deepEqual(await h.session.start(), tc.want);
      assert.equal(h.settings.detectTock.mock.callCount(), tc.detects);
      assert.equal(h.tracker.connect.mock.callCount(), 1);
      assert.deepEqual(h.time.pending(), []);
    });
  }
});

describe("Session.reconnect", { concurrency: true }, () => {
  const cases: { name: string; connection: Connection }[] = [
    { name: "gives the connection tock reached", connection: connected },
    { name: "a failure comes back as the connection, not thrown", connection: failed },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const h = harness({ tockPath: homebrew, connection: tc.connection });
      assert.deepEqual(await h.session.reconnect(), tc.connection);
      assert.equal(h.tracker.connect.mock.callCount(), 1);
    });
  }
});

describe("Session on a settings change", { concurrency: true }, () => {
  const cases: {
    name: string;
    changes: [Partial<Settings>, Partial<Settings>][];
    pending: number[];
    plans: RefreshPlan[];
    connects: number;
  }[] = [
    {
      name: "a new path reconnects once typing settles",
      changes: [
        [{ tockPath: "/opt" }, { tockPath: "/usr/local/bin/tock" }],
        [{ tockPath: homebrew }, { tockPath: "/opt" }],
      ],
      pending: [RECONNECT_DELAY_MS],
      plans: [],
      connects: 1,
    },
    {
      name: "refresh settings change how changes are picked up",
      changes: [
        [
          { refreshMode: "poll", pollSeconds: 10 },
          { refreshMode: "watch", pollSeconds: 30 },
        ],
      ],
      pending: [],
      plans: [{ mode: "poll", pollSeconds: 10 }],
      connects: 0,
    },
    {
      name: "other settings change neither",
      changes: [[{ projectProperty: "client" }, { projectProperty: "tock-project" }]],
      pending: [],
      plans: [],
      connects: 0,
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const h = harness({ tockPath: "/usr/local/bin/tock", connection: connected });
      for (const [current, previous] of tc.changes) {
        h.change(current, previous);
      }
      assert.deepEqual(
        h.time.pending().map((entry) => entry.ms),
        tc.pending,
      );
      assert.deepEqual(h.plans(), tc.plans);
      h.time.fire();
      await settle();
      assert.equal(h.tracker.connect.mock.callCount(), tc.connects);
    });
  }
});

describe("Session.dispose", () => {
  test("drops a pending reconnect and stops listening to the settings", () => {
    const h = harness({ tockPath: "/usr/local/bin/tock", connection: connected });
    h.change({ tockPath: homebrew }, { tockPath: "/usr/local/bin/tock" });
    h.session.dispose();
    assert.deepEqual(h.time.pending(), []);
    assert.equal(h.unsubscribe.mock.callCount(), 1);
  });
});
