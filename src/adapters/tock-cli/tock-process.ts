import { errAsync, fromThrowable, type ResultAsync } from "neverthrow";
import { tockError, type TockError } from "../../core/errors/errors.ts";
import type { Decoder } from "./json-decoder.ts";
import type { ProcessFailure, ProcessRunner } from "./process-runner.ts";

/** What runs tock. The binary's path is read on every call, so a new one applies at once. */
export interface TockProcessOptions {
  readonly runner: ProcessRunner;
  readonly binary: () => string;
  readonly timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 10_000;

/**
 * Runs one `tock <command> --json <args>` and decodes what it prints; any failure comes back as
 * a TockError. Gateways build on it.
 */
export class TockProcess {
  readonly #runner: ProcessRunner;
  readonly #binary: () => string;
  readonly #timeoutMs: number;

  constructor(options: TockProcessOptions) {
    this.#runner = options.runner;
    this.#binary = options.binary;
    this.#timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  run<T>(command: string, args: readonly string[], decode: Decoder<T>): ResultAsync<T, TockError> {
    const binary = this.#binary();
    if (binary === "") {
      return errAsync(tockError("not-configured", "The path to tock is not set."));
    }
    // `--json` goes before `args`, so free text after a `--` in them stays text.
    const argv = [...command.split(" "), "--json", ...args];
    const unreadable = (cause: unknown): TockError =>
      tockError("bad-output", `tock ${command} printed output the plugin can't read.`, cause);
    return this.#runner
      .run(binary, argv, { timeoutMs: this.#timeoutMs })
      .mapErr((failure) => gatewayError(failure, `tock ${command}`))
      .andThen((stdout) =>
        parseJson(stdout)
          .andThen((json) => decode(json, "$"))
          .mapErr(unreadable),
      );
  }
}

// JSON.parse is the one call here that throws; it becomes a Result at once.
const parseJson = fromThrowable((text: string): unknown => JSON.parse(text));

function gatewayError(failure: ProcessFailure, command: string): TockError {
  switch (failure.kind) {
    case "not-found":
      return tockError("not-found", "tock was not found at the configured path.", failure);
    case "timeout":
      return tockError("timeout", `${command} did not finish in time.`, failure);
    case "exit": {
      const message = errorMessage(failure.stderr) || failure.message;
      return tockError(
        /unknown (command|flag|shorthand flag)/.test(message) ? "unsupported" : "failed",
        message,
        failure,
      );
    }
  }
}

/**
 * tock prints notices (such as a working-hours stop) on stderr too, so the line cobra marks
 * with "Error:" wins over the first line.
 */
export function errorMessage(stderr: string): string {
  const lines = stderr
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const marked = lines.find((line) => line.startsWith("Error:"));
  return (marked ?? lines[0] ?? "").replace(/^Error:\s*/, "");
}
