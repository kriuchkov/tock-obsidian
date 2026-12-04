import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Activity } from "../../../src/core/models/activity.ts";
import type { TrackerState } from "../../../src/core/models/tracking.ts";
import type { ActivityResolver } from "../../../src/core/ports/ports.ts";
import { Ticker } from "../../../src/services/live/ticker.ts";
import { Store } from "../../../src/services/shared/store.ts";
import { activity, at, sampleInfo } from "../../support/builders.ts";
import { FakeTime } from "../../support/fakes.ts";
import { mockOf } from "../../support/mocks.ts";

const running = activity();

function tickerOver(time: FakeTime): { ticker: Ticker; run: (activity: Activity | null) => void } {
  const state = new Store<TrackerState>({
    connection: { status: "connected", info: sampleInfo },
    running: null,
  });
  const ticker = new Ticker({ tracker: mockOf<ActivityResolver>({ state }), time });
  ticker.start();
  const run = (now: Activity | null): void => {
    state.update((current) => ({ ...current, running: now }));
  };
  return { ticker, run };
}

describe("Ticker.start", () => {
  const cases: { name: string; start: boolean; active: number[] }[] = [
    { name: "no timer before start, even with an activity running", start: false, active: [] },
    { name: "start picks up the activity already running", start: true, active: [1000] },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      const time = new FakeTime();
      const state = new Store<TrackerState>({
        connection: { status: "connected", info: sampleInfo },
        running,
      });
      const ticker = new Ticker({ tracker: mockOf<ActivityResolver>({ state }), time });
      if (tc.start) {
        ticker.start();
      }
      assert.deepEqual(
        time.active().map((timer) => timer.ms),
        tc.active,
      );
    });
  }
});

describe("Ticker's timer", () => {
  const cases: { name: string; running: (Activity | null)[]; active: number[]; started: number }[] =
    [
      { name: "nothing running, no timer", running: [], active: [], started: 0 },
      {
        name: "an activity runs: one timer a second",
        running: [running],
        active: [1000],
        started: 1,
      },
      {
        name: "a change to the running activity keeps the timer",
        running: [running, { ...running, notes: "Draft" }],
        active: [1000],
        started: 1,
      },
      {
        name: "the activity stops, and so does the timer",
        running: [running, null],
        active: [],
        started: 1,
      },
      {
        name: "another start starts it again",
        running: [running, null, running],
        active: [1000],
        started: 2,
      },
    ];

  for (const tc of cases) {
    test(tc.name, () => {
      const time = new FakeTime();
      const { run } = tickerOver(time);
      tc.running.forEach(run);
      assert.deepEqual(
        time.active().map((timer) => timer.ms),
        tc.active,
      );
      assert.equal(time.timers.length, tc.started);
    });
  }
});

describe("Ticker.subscribe", () => {
  const now = at("2026-12-02T14:32:00");
  const cases: { name: string; unsubscribed: string[]; want: string[] }[] = [
    {
      name: "every listener hears each tick, with the time",
      unsubscribed: [],
      want: [`a ${now.toISOString()}`, `b ${now.toISOString()}`],
    },
    {
      name: "a listener that unsubscribed hears nothing more",
      unsubscribed: ["a"],
      want: [`b ${now.toISOString()}`],
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      const time = new FakeTime(now);
      const { ticker, run } = tickerOver(time);
      const heard: string[] = [];
      const unsubscribe = new Map(
        ["a", "b"].map(
          (name) =>
            [
              name,
              ticker.subscribe((tick) => heard.push(`${name} ${tick.toISOString()}`)),
            ] as const,
        ),
      );
      tc.unsubscribed.forEach((name) => unsubscribe.get(name)?.());
      run(running);
      time.active()[0]?.task();
      assert.deepEqual(heard, tc.want);
    });
  }
});

describe("Ticker.dispose", () => {
  test("stops the timer, and a later start starts none", () => {
    const time = new FakeTime();
    const { ticker, run } = tickerOver(time);
    run(running);
    ticker.dispose();
    run(null);
    run(running);
    assert.deepEqual(time.active(), []);
    assert.equal(time.timers.length, 1);
  });
});

describe("Ticker.now", () => {
  test("the time provider's time", () => {
    const time = new FakeTime(at("2026-12-02T14:32:00"));
    assert.deepEqual(tickerOver(time).ticker.now(), at("2026-12-02T14:32:00"));
  });
});
