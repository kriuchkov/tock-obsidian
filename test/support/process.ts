import { okAsync } from "neverthrow";
import type { ProcessFailure, ProcessRunner } from "../../src/adapters/tock-cli/process-runner.ts";
import { mockOf, type Mocked } from "./mocks.ts";

/** A runner that prints `answers` in call order; a call past them fails the test. */
export function runnerPrinting(...answers: string[]): Mocked<ProcessRunner> {
  const runner = mockOf<ProcessRunner>();
  answers.forEach((stdout, call) => {
    runner.run.mock.mockImplementationOnce(() => okAsync<string, ProcessFailure>(stdout), call);
  });
  return runner;
}

export function argv(runner: Mocked<ProcessRunner>): (readonly string[])[] {
  return runner.run.mock.calls.map((call) => call.arguments[1]);
}
