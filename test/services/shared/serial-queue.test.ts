import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { SerialQueue } from "../../../src/services/shared/serial-queue.ts";

describe("SerialQueue.run", { concurrency: true }, () => {
  const cases: { name: string; first: () => Promise<string>; want: string[] }[] = [
    {
      name: "tasks run one at a time, in call order",
      first: () => Promise.resolve("first"),
      want: ["first starts", "first ends", "second"],
    },
    {
      name: "a task that throws doesn't stop the ones after it",
      first: () => Promise.reject(new Error("bug")),
      want: ["first starts", "first ends", "second"],
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const queue = new SerialQueue();
      const order: string[] = [];
      let finish = (): void => undefined;
      const slow = new Promise<void>((resolve) => (finish = resolve));
      const first = queue.run(async () => {
        order.push("first starts");
        await slow;
        order.push("first ends");
        return tc.first();
      });
      const second = queue.run(() => {
        order.push("second");
        return Promise.resolve("second");
      });
      finish();
      await Promise.allSettled([first, second]);
      assert.deepEqual(order, tc.want);
    });
  }
});
