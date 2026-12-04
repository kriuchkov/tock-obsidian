import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { err, errAsync, ok, okAsync, ResultAsync, type Result } from "neverthrow";
import { CommandRunner } from "../../../src/services/shared/command-runner.ts";
import { FakeTime } from "../../support/fakes.ts";

const QUIET_MS = 1000;

describe("CommandRunner.read and write", { concurrency: true }, () => {
  const cases: {
    name: string;
    run: (runner: CommandRunner) => ResultAsync<string, string>;
    want: Result<string, string>;
    revision: number;
  }[] = [
    {
      name: "a read gives its result and changes nothing",
      run: (runner) => runner.read(() => okAsync("read")),
      want: ok("read"),
      revision: 0,
    },
    {
      name: "a write that succeeds counts a change",
      run: (runner) => runner.write(() => okAsync("written")),
      want: ok("written"),
      revision: 1,
    },
    {
      name: "a write that fails counts none",
      run: (runner) => runner.write(() => errAsync("locked")),
      want: err("locked"),
      revision: 0,
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const runner = new CommandRunner(new FakeTime(), QUIET_MS);
      assert.deepEqual(await tc.run(runner), tc.want);
      assert.equal(runner.revision.get(), tc.revision);
    });
  }
});

describe("CommandRunner.isQuiet", () => {
  const cases: { name: string; ran: boolean; later: number; want: boolean }[] = [
    { name: "before any command", ran: false, later: 0, want: false },
    {
      name: "right after a command, whose file events are its own",
      ran: true,
      later: QUIET_MS - 1,
      want: true,
    },
    { name: "once the quiet time passed", ran: true, later: QUIET_MS, want: false },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const time = new FakeTime();
      const runner = new CommandRunner(time, QUIET_MS);
      if (tc.ran) {
        await runner.read(() => okAsync(null));
      }
      time.advance(tc.later);
      assert.equal(runner.isQuiet(), tc.want);
    });
  }
});

describe("CommandRunner order", () => {
  const cases: { name: string; first: () => ResultAsync<null, string> }[] = [
    { name: "the next command waits for one that succeeds", first: () => okAsync(null) },
    { name: "and for one that fails", first: () => errAsync("locked") },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const runner = new CommandRunner(new FakeTime(), QUIET_MS);
      const order: string[] = [];
      let finish = (): void => undefined;
      const slow = new Promise<void>((resolve) => (finish = resolve));
      const first = runner.write(() => {
        order.push("first starts");
        return new ResultAsync(
          slow.then(async () => {
            order.push("first ends");
            return tc.first();
          }),
        );
      });
      const second = runner.read(() => {
        order.push("second starts");
        return okAsync(null);
      });
      finish();
      await Promise.all([first, second]);
      assert.deepEqual(order, ["first starts", "first ends", "second starts"]);
    });
  }
});
