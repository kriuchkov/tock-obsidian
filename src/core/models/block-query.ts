import { err, ok, type Result } from "neverthrow";
import { parseDay } from "./calendar.ts";
import type { Period, RelativePeriod } from "./period.ts";
import type { ReminderPeriod } from "./reminder.ts";

/**
 * A ```tock block's body: a tock command line without `tock` and `--json`. Only commands
 * that read are allowed, so opening a note never changes the log.
 */
export type BlockQuery = ReportQuery | CurrentQuery | RemindQuery;

/**
 * `report`, with tock's flags. An empty project or description matches any; a summary gives totals
 * per project instead of a list.
 */
export interface ReportQuery {
  readonly kind: "report";
  readonly period: Period;
  readonly project: string;
  readonly description: string;
  readonly summary: boolean;
}

/** `current`: the running activity. */
export interface CurrentQuery {
  readonly kind: "current";
}

/** `remind list`, with at most one of `--today`, `--week`, `--overdue`. */
export interface RemindQuery {
  readonly kind: "remind";
  readonly period: ReminderPeriod;
}

export type BlockQueryError =
  | { readonly reason: "empty" }
  | { readonly reason: "unclosed-quote" }
  | { readonly reason: "unsupported-command"; readonly command: string }
  | { readonly reason: "unknown-flag"; readonly flag: string }
  | { readonly reason: "missing-value"; readonly flag: string }
  | { readonly reason: "bad-date"; readonly flag: string; readonly value: string }
  | { readonly reason: "many-periods"; readonly periods: readonly string[] }
  | { readonly reason: "unexpected-argument"; readonly value: string };

export const BLOCK_COMMANDS = ["report", "current", "remind list"] as const;

const REMIND_PERIODS: Record<string, ReminderPeriod> = {
  "--today": "today",
  "--week": "week",
  "--overdue": "overdue",
};

const RELATIVE: Record<string, RelativePeriod> = {
  "--today": "today",
  "--yesterday": "yesterday",
  "--week": "week",
  "--month": "month",
  "--quarter": "quarter",
  "--year": "year",
};

const VALUE_FLAGS: Record<string, "date" | "from" | "to" | "project" | "description"> = {
  "--date": "date",
  "--from": "from",
  "--to": "to",
  "--project": "project",
  "-p": "project",
  "--description": "description",
  "-d": "description",
};

export function parseBlockQuery(source: string): Result<BlockQuery, BlockQueryError> {
  const tokens = tokenize(source);
  if (tokens === null) {
    return err({ reason: "unclosed-quote" });
  }
  const words = tokens[0] === "tock" ? tokens.slice(1) : tokens;
  const [command, ...args] = words.filter((word) => word !== "--json");
  switch (command) {
    case undefined:
      return err({ reason: "empty" });
    case "report":
      return parseReport(args);
    case "current": {
      const [extra] = args;
      return extra === undefined ? ok({ kind: "current" }) : err(unexpected(extra));
    }
    case "remind":
      return parseRemind(args);
    default:
      return err({ reason: "unsupported-command", command });
  }
}

/** Only `list` reads; the other remind commands change reminders. */
function parseRemind(args: readonly string[]): Result<BlockQuery, BlockQueryError> {
  const [sub, ...flags] = args;
  if (sub !== "list" && sub !== "ls") {
    return err({
      reason: "unsupported-command",
      command: `remind${sub === undefined ? "" : ` ${sub}`}`,
    });
  }
  const periods: ReminderPeriod[] = [];
  for (const flag of flags) {
    const period = REMIND_PERIODS[flag];
    if (period === undefined) {
      return err(unexpected(flag));
    }
    periods.push(period);
  }
  if (periods.length > 1) {
    return err({ reason: "many-periods", periods: Object.keys(REMIND_PERIODS) });
  }
  return ok({ kind: "remind", period: periods[0] ?? "default" });
}

function unexpected(word: string): BlockQueryError {
  return word.startsWith("-")
    ? { reason: "unknown-flag", flag: word }
    : { reason: "unexpected-argument", value: word };
}

/** Values the report flags collected, before they make a period. */
interface ReportFlags {
  relative: RelativePeriod[];
  date: string | null;
  from: string | null;
  to: string | null;
  project: string;
  description: string;
  summary: boolean;
}

function parseReport(args: readonly string[]): Result<BlockQuery, BlockQueryError> {
  const flags: ReportFlags = {
    relative: [],
    date: null,
    from: null,
    to: null,
    project: "",
    description: "",
    summary: false,
  };
  const rest = [...args];
  for (let arg = rest.shift(); arg !== undefined; arg = rest.shift()) {
    const [flag = "", inline] =
      arg.startsWith("--") && arg.includes("=") ? splitOnce(arg, "=") : [arg, undefined];
    const relative = RELATIVE[flag];
    const valueFlag = VALUE_FLAGS[flag];
    if (relative !== undefined) {
      flags.relative.push(relative);
    } else if (flag === "--summary" || flag === "-s") {
      flags.summary = true;
    } else if (valueFlag !== undefined) {
      const value = inline ?? rest.shift();
      if (value === undefined) {
        return err({ reason: "missing-value", flag });
      }
      flags[valueFlag] = value;
    } else {
      return err(unexpected(arg));
    }
  }
  return toPeriod(flags).map((period) => ({
    kind: "report",
    period,
    project: flags.project,
    description: flags.description,
    summary: flags.summary,
  }));
}

function toPeriod(flags: ReportFlags): Result<Period, BlockQueryError> {
  const ranged = flags.from !== null || flags.to !== null;
  const count = flags.relative.length + (flags.date === null ? 0 : 1) + (ranged ? 1 : 0);
  if (count > 1) {
    return err({
      reason: "many-periods",
      periods: [...Object.keys(RELATIVE), "--date", "--from/--to"],
    });
  }
  const [relative] = flags.relative;
  if (relative !== undefined) {
    return ok({ kind: "relative", name: relative });
  }
  if (flags.date !== null) {
    const day = parseDay(flags.date);
    return day === null
      ? err({ reason: "bad-date", flag: "--date", value: flags.date })
      : ok({ kind: "between", from: day, to: day });
  }
  if (!ranged) {
    return ok({ kind: "all" });
  }
  const from = flags.from === null ? null : parseDay(flags.from);
  const to = flags.to === null ? null : parseDay(flags.to);
  if (flags.from !== null && from === null) {
    return err({ reason: "bad-date", flag: "--from", value: flags.from });
  }
  if (flags.to !== null && to === null) {
    return err({ reason: "bad-date", flag: "--to", value: flags.to });
  }
  return ok({ kind: "between", from, to });
}

function splitOnce(text: string, separator: string): [string, string] {
  const index = text.indexOf(separator);
  return [text.slice(0, index), text.slice(index + separator.length)];
}

/** Splits on whitespace; "double" or 'single' quotes keep spaces. Null for an unclosed quote. */
export function tokenize(source: string): string[] | null {
  const tokens: string[] = [];
  let current = "";
  let quote: string | null = null;
  let inToken = false;
  for (const char of source) {
    if (quote !== null) {
      if (char === quote) {
        quote = null;
      } else {
        current += char;
      }
    } else if (char === '"' || char === "'") {
      quote = char;
      inToken = true;
    } else if (/\s/.test(char)) {
      if (inToken) {
        tokens.push(current);
        current = "";
        inToken = false;
      }
    } else {
      current += char;
      inToken = true;
    }
  }
  if (quote !== null) {
    return null;
  }
  if (inToken) {
    tokens.push(current);
  }
  return tokens;
}
