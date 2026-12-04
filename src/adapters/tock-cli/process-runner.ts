import { execFile, type ExecFileException } from "node:child_process";
import { err, ok, ResultAsync, type Result } from "neverthrow";

export interface RunOptions {
  readonly timeoutMs: number;
}

/** Runs a program to completion. The seam the tock adapter is tested through. */
export interface ProcessRunner {
  run(
    file: string,
    args: readonly string[],
    options: RunOptions,
  ): ResultAsync<string, ProcessFailure>;
}

/** Why a program didn't finish well, with what it printed on stderr. */
export interface ProcessFailure {
  readonly kind: "not-found" | "timeout" | "exit";
  readonly message: string;
  readonly stderr: string;
}

const MAX_OUTPUT_BYTES = 16 * 1024 * 1024;

export class NodeProcessRunner implements ProcessRunner {
  run(
    file: string,
    args: readonly string[],
    options: RunOptions,
  ): ResultAsync<string, ProcessFailure> {
    const done = new Promise<Result<string, ProcessFailure>>((resolve) => {
      execFile(
        file,
        [...args],
        {
          encoding: "utf8",
          timeout: options.timeoutMs,
          maxBuffer: MAX_OUTPUT_BYTES,
          env: { ...process.env, NO_COLOR: "1" },
        },
        (error, stdout, stderr) => {
          resolve(error === null ? ok(stdout) : err(classify(error, stderr)));
        },
      );
    });
    return new ResultAsync(done);
  }
}

function classify(error: ExecFileException, stderr: string): ProcessFailure {
  const kind =
    error.code === "ENOENT" || error.code === "EACCES"
      ? "not-found"
      : error.killed === true
        ? "timeout"
        : "exit";
  return { kind, message: error.message, stderr };
}
