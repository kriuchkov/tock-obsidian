import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { err, errAsync, ok, okAsync, type Result } from "neverthrow";
import type {
  ProcessFailure,
  ProcessRunner,
} from "../../../src/adapters/tock-cli/process-runner.ts";
import { activityList } from "../../../src/adapters/tock-cli/tock-json.ts";
import { errorMessage, TockProcess } from "../../../src/adapters/tock-cli/tock-process.ts";
import { tockError, type TockError } from "../../../src/core/errors/errors.ts";
import type { Activity } from "../../../src/core/models/activity.ts";
import { activity, at } from "../../support/builders.ts";
import { mockOf } from "../../support/mocks.ts";

const BIN = "/opt/homebrew/bin/tock";
const RUN = [BIN, ["report", "--json", "--today"], { timeoutMs: 1234 }];
const UNREADABLE = "tock report printed output the plugin can't read.";

const notFound: ProcessFailure = { kind: "not-found", message: "spawn ENOENT", stderr: "" };
const killed: ProcessFailure = { kind: "timeout", message: "killed", stderr: "" };
const exit = (stderr: string): ProcessFailure => ({
  kind: "exit",
  message: "exit status 1",
  stderr,
});
const noticeThenError = exit(
  "Stopped Backend at 18:00 (working hours)\nError: no active activity\nUsage: ...",
);
const unknownCommand = exit('Error: unknown command "config" for "tock"');
const unknownFlag = exit("Error: unknown flag: --json\nUsage: ...");
const silent = exit("");

function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error("expected a throw");
}

describe("TockProcess.run", { concurrency: true }, () => {
  const cases: {
    name: string;
    binary: string;
    answer: string | ProcessFailure;
    want: Result<Activity[], TockError>;
    calls: unknown[];
  }[] = [
    {
      name: "runs `tock <command> --json <args>` with the binary and timeout, and decodes what it prints",
      binary: BIN,
      answer:
        '[{"project": "Backend", "description": "Review", "start_time": "2026-12-02T10:00:00Z"}]',
      want: ok([activity({ description: "Review", start: at("2026-12-02T10:00:00Z") })]),
      calls: [RUN],
    },
    {
      name: "no path set: nothing runs",
      binary: "",
      answer: "[]",
      want: err(tockError("not-configured", "The path to tock is not set.")),
      calls: [],
    },
    {
      name: "the binary is missing",
      binary: BIN,
      answer: notFound,
      want: err(tockError("not-found", "tock was not found at the configured path.", notFound)),
      calls: [RUN],
    },
    {
      name: "tock doesn't finish in time",
      binary: BIN,
      answer: killed,
      want: err(tockError("timeout", "tock report did not finish in time.", killed)),
      calls: [RUN],
    },
    {
      name: "tock's own error, from its Error: line after the notices",
      binary: BIN,
      answer: noticeThenError,
      want: err(tockError("failed", "no active activity", noticeThenError)),
      calls: [RUN],
    },
    {
      name: "an exit with nothing on stderr keeps the process's message",
      binary: BIN,
      answer: silent,
      want: err(tockError("failed", "exit status 1", silent)),
      calls: [RUN],
    },
    {
      name: "a tock without the command",
      binary: BIN,
      answer: unknownCommand,
      want: err(tockError("unsupported", 'unknown command "config" for "tock"', unknownCommand)),
      calls: [RUN],
    },
    {
      name: "a tock without the flag",
      binary: BIN,
      answer: unknownFlag,
      want: err(tockError("unsupported", "unknown flag: --json", unknownFlag)),
      calls: [RUN],
    },
    {
      name: "output that isn't JSON",
      binary: BIN,
      answer: "Stopped.",
      want: err(
        tockError(
          "bad-output",
          UNREADABLE,
          thrownBy(() => JSON.parse("Stopped.")),
        ),
      ),
      calls: [RUN],
    },
    {
      name: "JSON of another shape, with the decode error as the cause",
      binary: BIN,
      answer: '[{"project": "Backend"}]',
      want: err(
        tockError("bad-output", UNREADABLE, { path: "$[0].description", expected: "a string" }),
      ),
      calls: [RUN],
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const runner = mockOf<ProcessRunner>();
      runner.run.mock.mockImplementation(() =>
        typeof tc.answer === "string"
          ? okAsync<string, ProcessFailure>(tc.answer)
          : errAsync<string, ProcessFailure>(tc.answer),
      );
      const tock = new TockProcess({ runner, binary: () => tc.binary, timeoutMs: 1234 });

      assert.deepEqual(await tock.run("report", ["--today"], activityList), tc.want);
      assert.deepEqual(
        runner.run.mock.calls.map((call) => call.arguments),
        tc.calls,
      );
    });
  }
});

describe("errorMessage", () => {
  const cases: { name: string; stderr: string; want: string }[] = [
    {
      name: "cobra's Error: line wins over notices before it",
      stderr: "notice\n\nError: boom\nUsage:\n  tock stop",
      want: "boom",
    },
    { name: "without one, the first line", stderr: "  just this\n", want: "just this" },
    { name: "nothing printed", stderr: "", want: "" },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(errorMessage(tc.stderr), tc.want);
    });
  }
});
