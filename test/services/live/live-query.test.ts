import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { setImmediate as settle } from "node:timers/promises";
import { err, ok, ResultAsync, type Result } from "neverthrow";
import { tockError, type TockError } from "../../../src/core/errors/errors.ts";
import type { QueryState } from "../../../src/core/models/tracking.ts";
import { liveQuery, LiveQueries } from "../../../src/services/live/live-query.ts";
import { Store } from "../../../src/services/shared/store.ts";

type Answer = Result<string, TockError>;

/** The queries one watch made, in order; each answers when the row says so. */
interface Queries {
  readonly changes: Store<number>;
  readonly stop: () => void;
  answer(index: number, result: Answer): Promise<void>;
}

const slow = tockError("timeout", "slow");

describe("liveQuery", { concurrency: true }, () => {
  const cases: {
    name: string;
    act: (queries: Queries) => Promise<void>;
    want: QueryState<string>[];
    asked: number;
  }[] = [
    {
      name: "loading, then the answer, then a new answer after each change",
      act: async (queries) => {
        await queries.answer(0, ok("first"));
        queries.changes.set(1);
        await queries.answer(1, ok("second"));
      },
      want: [
        { status: "loading" },
        { status: "ready", value: "first" },
        { status: "ready", value: "second" },
      ],
      asked: 2,
    },
    {
      name: "an answer that arrives after a newer query started is dropped",
      act: async (queries) => {
        queries.changes.set(1);
        await queries.answer(1, ok("new"));
        await queries.answer(0, ok("old"));
      },
      want: [{ status: "loading" }, { status: "ready", value: "new" }],
      asked: 2,
    },
    {
      name: "a failure renders as failed, with tock's error",
      act: (queries) => queries.answer(0, err(slow)),
      want: [{ status: "loading" }, { status: "failed", error: slow }],
      asked: 1,
    },
    {
      name: "after stop nothing renders and nothing is asked",
      act: async (queries) => {
        queries.stop();
        queries.changes.set(1);
        await queries.answer(0, ok("late"));
      },
      want: [{ status: "loading" }],
      asked: 1,
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const changes = new Store(0);
      const pending: ((result: Answer) => void)[] = [];
      const states: QueryState<string>[] = [];
      const query = (): ResultAsync<string, TockError> =>
        new ResultAsync(new Promise<Answer>((resolve) => pending.push(resolve)));
      const stop = liveQuery(changes, query, (state) => states.push(state));
      await tc.act({
        changes,
        stop,
        answer: (index, result) => {
          pending[index]?.(result);
          return settle();
        },
      });
      assert.deepEqual(states, tc.want);
      assert.equal(pending.length, tc.asked);
    });
  }
});

describe("LiveQueries.watch", () => {
  test("watches a query against the data's changes", async () => {
    const states: QueryState<string>[] = [];
    new LiveQueries(new Store(0)).watch(
      () => new ResultAsync(Promise.resolve(ok("first"))),
      (state) => states.push(state),
    );
    await settle();
    assert.deepEqual(states, [{ status: "loading" }, { status: "ready", value: "first" }]);
  });
});
