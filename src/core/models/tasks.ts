import { elapsedMs, isRunning, type Activity } from "./activity.ts";
import type { StartForm } from "./tracking.ts";

/**
 * A Markdown task line, "- [ ] Pagination for /activities #api ^tock-7m1q", taken apart. The
 * description is what tock gets: the text without tags, block id and link syntax. The block id is
 * the plugin's (`tock-…`) or one the user set; the text ends before it and any trailing spaces.
 */
export interface TaskLine {
  readonly checked: boolean;
  readonly description: string;
  readonly tags: readonly string[];
  readonly blockId: string | null;
  readonly textEnd: number;
}

const TASK = /^\s*(?:[-*+]|\d+[.)])\s+\[(.)\]\s+(.*)$/;
const BLOCK_ID = /\s\^([A-Za-z0-9-]+)\s*$/;
/** Obsidian tags: letters, digits, _ / -, and not only digits (#128 is no tag). */
const TAG = /(^|\s)#((?=[\p{L}\p{N}_/-]*[\p{L}_/-])[\p{L}\p{N}_/-]+)/gu;

export const BLOCK_PREFIX = "tock-";

/** Whether the line's block id is one the plugin added, which the editor may hide. */
export function hasOwnBlockId(task: TaskLine): boolean {
  return task.blockId?.startsWith(BLOCK_PREFIX) === true;
}

export function parseTaskLine(line: string): TaskLine | null {
  const match = TASK.exec(line);
  if (match === null) {
    return null;
  }
  const [, mark = " ", rest = ""] = match;
  const blockMatch = BLOCK_ID.exec(rest);
  const text = (blockMatch === null ? rest : rest.slice(0, blockMatch.index)).trimEnd();
  /* node:coverage ignore next */
  const tags = [...text.matchAll(TAG)].map((tag) => tag[2] ?? "");
  return {
    checked: mark !== " ",
    description: plainText(text.replace(TAG, "$1")),
    tags: [...new Set(tags)],
    blockId: blockMatch?.[1] ?? null,
    // `rest` runs to the end of the line, so the text starts where the line minus `rest` ends.
    textEnd: line.length - rest.length + text.length,
  };
}

/** Link syntax to its visible text, spaces collapsed: "[[Backend|API]] work" → "API work". */
export function plainText(markdown: string): string {
  return markdown
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** A fresh id such as "tock-7m1q". */
export function newBlockId(random: () => number): string {
  let suffix = "";
  for (let i = 0; i < 4; i++) {
    suffix += Math.floor(random() * 36).toString(36);
  }
  return `${BLOCK_PREFIX}${suffix}`;
}

/** A change to one line: [from, to) becomes `insert`. Offsets count from the line's start. */
export interface LineEdit {
  readonly from: number;
  readonly to: number;
  readonly insert: string;
}

/** Puts " ^id" right after the task text, in place of whatever followed it. */
export function blockIdEdit(line: string, id: string): LineEdit {
  const textEnd = parseTaskLine(line)?.textEnd ?? line.length;
  return { from: textEnd, to: line.length, insert: ` ^${id}` };
}

export function blockLink(linktext: string, id: string): string {
  return `[[${linktext}#^${id}]]`;
}

const LINKED_BLOCK = /\[\[[^\]#|]*#\^([A-Za-z0-9-]+)(?:\|[^\]]*)?\]\]/g;

export function linkedBlockIds(notes: string): string[] {
  /* node:coverage ignore next */
  return [...new Set([...notes.matchAll(LINKED_BLOCK)].map((match) => match[1] ?? ""))];
}

/** Whether any line is a task with a block id: only those can have tracked time. */
export function hasBlockTask(lines: Iterable<string>): boolean {
  for (const line of lines) {
    const rest = TASK.exec(line)?.[2];
    if (rest !== undefined && BLOCK_ID.test(rest)) {
      return true;
    }
  }
  return false;
}

/**
 * Time per block id from the finished activities. The running one is left out: its task's chip
 * counts on from its start.
 */
export function taskTimes(activities: readonly Activity[], now: Date): Map<string, number> {
  return timeByBlock(
    activities.filter((activity) => !isRunning(activity)),
    now,
  );
}

export function timeByBlock(activities: readonly Activity[], now: Date): Map<string, number> {
  const totals = new Map<string, number>();
  for (const activity of activities) {
    for (const id of linkedBlockIds(activity.notes)) {
      totals.set(id, (totals.get(id) ?? 0) + elapsedMs(activity, now));
    }
  }
  return totals;
}

export function isTaskRunning(task: TaskLine, running: Activity | null): boolean {
  return (
    running !== null &&
    task.blockId !== null &&
    linkedBlockIds(running.notes).includes(task.blockId)
  );
}

/**
 * What a task line shows after its text: a button, the time from finished activities, and, while
 * the task runs, when its activity started.
 */
export interface TaskControls {
  readonly button: "start" | "stop" | null;
  readonly finishedMs: number;
  readonly since: Date | null;
}

export function taskControls(
  task: TaskLine,
  running: Activity | null,
  finished: ReadonlyMap<string, number>,
): TaskControls {
  const finishedMs = task.blockId === null ? 0 : (finished.get(task.blockId) ?? 0);
  if (running !== null && isTaskRunning(task, running)) {
    return { button: "stop", finishedMs, since: running.start };
  }
  return { button: task.checked ? null : "start", finishedMs, since: null };
}

/**
 * A task line as the editor shows it: the task, its controls, a stop while its activity runs, and
 * whether another activity runs that it could be linked to.
 */
export interface TaskLineView {
  readonly task: TaskLine;
  readonly canLink: boolean;
  readonly controls: TaskControls;
}

/** Why a line can't be tracked. */
export type NotTrackable = { readonly kind: "not-a-task" } | { readonly kind: "no-text" };

/**
 * What starting or stopping a task did. A stop finds no activity when it had already ended; a
 * note that names no project hands over to the start form, filled in.
 */
export type TaskToggle =
  | NotTrackable
  | { readonly kind: "stopped"; readonly activity: Activity | null }
  | { readonly kind: "started"; readonly activity: Activity }
  | { readonly kind: "needs-form"; readonly form: StartForm };

/** What linking a task to the running activity did. */
export type TaskLink =
  | NotTrackable
  | { readonly kind: "nothing-running" }
  | { readonly kind: "linked"; readonly activity: Activity };
