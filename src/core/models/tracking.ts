import type { TockError } from "../errors/errors.ts";
import type { Activity } from "./activity.ts";
import type { NoteContext } from "./notes.ts";
import type { OpenRange } from "./period.ts";
import type { RecentWork } from "./recent.ts";
import type { TockInfo } from "./tock-info.ts";

/**
 * Where the plugin stands with tock. A connected tock that predates `tock config` gives no info.
 */
export type Connection =
  | { readonly status: "connecting" }
  | { readonly status: "connected"; readonly info: TockInfo | null }
  | { readonly status: "failed"; readonly error: TockError };

/** The last known connection and running activity. */
export interface TrackerState {
  readonly connection: Connection;
  readonly running: Activity | null;
}

/** What was worked on lately, for the start form. */
export interface RecentSnapshot {
  readonly work: readonly RecentWork[];
  readonly projects: readonly string[];
  readonly lastStoppedAt: Date | null;
}

/** What `tock report` selects. Empty strings match anything, as in tock. */
export interface ReportFilter extends OpenRange {
  readonly project: string;
  readonly description: string;
}

/** A report block's answer: the days it covers and what was tracked on them. */
export interface BlockReport {
  readonly range: OpenRange;
  readonly activities: readonly Activity[];
}

/** Fields filled in before the start form opens, such as a task's text. */
export interface StartPrefill {
  readonly description: string;
  readonly tags: string;
}

/**
 * How the start form opens: for a note, with its link offered and on or off to begin with, and
 * maybe filled in.
 */
export interface StartForm {
  readonly note: NoteContext;
  readonly linkNote: boolean;
  readonly prefill: StartPrefill | null;
}

/** A read that views show: still loading, answered, or failed. */
export type QueryState<T> =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly value: T }
  | { readonly status: "failed"; readonly error: TockError };
