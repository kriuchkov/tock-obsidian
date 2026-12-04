import { err, ok, type Result } from "neverthrow";
import type { Activity } from "./activity.ts";
import { parseClockTime, type ClockTime } from "./calendar.ts";

/** Everything `tock start` needs. An empty note adds none; a null time starts now. */
export interface StartRequest {
  readonly project: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly note: string;
  readonly at: ClockTime | null;
}

/**
 * The start form as typed, before validation. A null time starts now; text must be a time such as
 * 9:30, so a blank one is invalid.
 */
export interface StartDraft {
  readonly project: string;
  readonly description: string;
  readonly tags: string;
  readonly note: string;
  readonly at: string | null;
}

export type StartDraftError = "project-required" | "description-required" | "invalid-time";

/** Splits "#api, review perf" into ["api", "review", "perf"], dropping repeats. */
export function parseTags(text: string): string[] {
  const tags = text
    .split(/[\s,]+/)
    .map((tag) => tag.replace(/^#+/, ""))
    .filter((tag) => tag !== "");
  return [...new Set(tags)];
}

/**
 * Both the project and the description are required: without them `tock start` opens an
 * interactive picker, which would hang with no terminal attached.
 */
export function validateStartDraft(
  draft: StartDraft,
): Result<StartRequest, readonly StartDraftError[]> {
  const errors: StartDraftError[] = [];
  const project = draft.project.trim();
  const description = draft.description.trim();
  const at = draft.at === null ? null : parseClockTime(draft.at);

  if (project === "") {
    errors.push("project-required");
  }
  if (description === "") {
    errors.push("description-required");
  }
  if (draft.at !== null && at === null) {
    errors.push("invalid-time");
  }
  if (errors.length > 0) {
    return err(errors);
  }
  return ok({ project, description, tags: parseTags(draft.tags), note: draft.note.trim(), at });
}

/**
 * Starting an activity again: the same project, description and tags, from now, without its notes.
 */
export function startAgainRequest(activity: Activity): StartRequest {
  return {
    project: activity.project,
    description: activity.description,
    tags: activity.tags,
    note: "",
    at: null,
  };
}
