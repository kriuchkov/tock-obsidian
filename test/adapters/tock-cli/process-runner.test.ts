import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { err, ok, type Result } from "neverthrow";
import {
  NodeProcessRunner,
  type ProcessFailure,
} from "../../../src/adapters/tock-cli/process-runner.ts";

// Real processes: Node itself stands in for tock, so the rows run anywhere the tests do.
describe("NodeProcessRunner.run", { concurrency: true }, () => {
  const node = process.execPath;
  const cases: {
    name: string;
    file: string;
    script: string;
    timeoutMs: number;
    want: Result<string, Pick<ProcessFailure, "kind" | "stderr">>;
  }[] = [
    {
      name: "what the program printed on stdout",
      file: node,
      script: "process.stdout.write('out'); process.stderr.write('note')",
      timeoutMs: 5000,
      want: ok("out"),
    },
    {
      name: "without colors",
      file: node,
      script: "process.stdout.write(process.env.NO_COLOR ?? '')",
      timeoutMs: 5000,
      want: ok("1"),
    },
    {
      name: "a failed exit, with its stderr",
      file: node,
      script: "process.stderr.write('Error: locked'); process.exit(1)",
      timeoutMs: 5000,
      want: err({ kind: "exit", stderr: "Error: locked" }),
    },
    {
      name: "a program that isn't there",
      file: "/nonexistent/tock",
      script: "",
      timeoutMs: 5000,
      want: err({ kind: "not-found", stderr: "" }),
    },
    {
      name: "a program that runs too long",
      file: node,
      script: "setTimeout(() => undefined, 5000)",
      timeoutMs: 100,
      want: err({ kind: "timeout", stderr: "" }),
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const result = await new NodeProcessRunner().run(tc.file, ["-e", tc.script], {
        timeoutMs: tc.timeoutMs,
      });
      assert.deepEqual(
        result.mapErr(({ kind, stderr }) => ({ kind, stderr })),
        tc.want,
      );
    });
  }
});
