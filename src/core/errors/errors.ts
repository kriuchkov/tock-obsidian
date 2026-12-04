/**
 * What went wrong talking to tock. "failed" is tock's own error, with its message; "unsupported"
 * is a tock that lacks a command or flag the plugin uses.
 */
export type TockErrorKind =
  "not-configured" | "not-found" | "timeout" | "failed" | "bad-output" | "unsupported";

/** A failure talking to tock, as a value in a Result; the UI words it by its kind. */
export interface TockError {
  readonly kind: TockErrorKind;
  readonly message: string;
  readonly cause?: unknown;
}

export function tockError(kind: TockErrorKind, message: string, cause?: unknown): TockError {
  return cause === undefined ? { kind, message } : { kind, message, cause };
}
