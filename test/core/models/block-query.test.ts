import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { err, ok, type Result } from "neverthrow";
import {
  parseBlockQuery,
  tokenize,
  type BlockQuery,
  type BlockQueryError,
  type ReportQuery,
} from "../../../src/core/models/block-query.ts";
import { at } from "../../support/builders.ts";

const remindPeriods = ["--today", "--week", "--overdue"];
const reportPeriods = [
  "--today",
  "--yesterday",
  "--week",
  "--month",
  "--quarter",
  "--year",
  "--date",
  "--from/--to",
];

describe("tokenize", () => {
  const cases: { name: string; source: string; want: string[] | null }[] = [
    {
      name: "quotes keep their spaces; newlines separate",
      source: `report  -p "Deep work" --description='a b'\n--today`,
      want: ["report", "-p", "Deep work", "--description=a b", "--today"],
    },
    { name: "empty quotes are an empty word", source: `report -p ""`, want: ["report", "-p", ""] },
    { name: "an open quote", source: `report -p "open`, want: null },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(tokenize(tc.source), tc.want);
    });
  }
});

describe("parseBlockQuery", () => {
  const report = (overrides: Partial<ReportQuery>): ReportQuery => ({
    kind: "report",
    period: { kind: "all" },
    project: "",
    description: "",
    summary: false,
    ...overrides,
  });
  const cases: { name: string; source: string; want: Result<BlockQuery, BlockQueryError> }[] = [
    { name: "report alone is all time", source: "report", want: ok(report({})) },
    {
      name: "report with long flags, `tock` and `--json` left out",
      source: "tock report --week -s --project=Backend --json",
      want: ok(
        report({ period: { kind: "relative", name: "week" }, project: "Backend", summary: true }),
      ),
    },
    {
      name: "report with short flags and a date",
      source: "report --date 2026-12-01 -d Standup",
      want: ok(
        report({
          period: {
            kind: "between",
            from: at("2026-12-01T00:00:00"),
            to: at("2026-12-01T00:00:00"),
          },
          description: "Standup",
        }),
      ),
    },
    { name: "current", source: "current", want: ok({ kind: "current" }) },
    {
      name: "current takes no flags",
      source: "current --today",
      want: err({ reason: "unknown-flag", flag: "--today" }),
    },
    { name: "remind list", source: "remind list", want: ok({ kind: "remind", period: "default" }) },
    {
      name: "remind ls with a period",
      source: "tock remind ls --overdue --json",
      want: ok({ kind: "remind", period: "overdue" }),
    },
    {
      name: "remind list with two periods",
      source: "remind list --today --week",
      want: err({ reason: "many-periods", periods: remindPeriods }),
    },
    {
      name: "remind list with a flag it lacks",
      source: "remind list --all",
      want: err({ reason: "unknown-flag", flag: "--all" }),
    },
    {
      name: "a remind command that writes",
      source: "remind done 3",
      want: err({ reason: "unsupported-command", command: "remind done" }),
    },
    {
      name: "remind without a command",
      source: "remind",
      want: err({ reason: "unsupported-command", command: "remind" }),
    },
    { name: "empty", source: "", want: err({ reason: "empty" }) },
    {
      name: "a command that writes",
      source: "start -p Backend",
      want: err({ reason: "unsupported-command", command: "start" }),
    },
    {
      name: "a misspelled flag",
      source: "report --wek",
      want: err({ reason: "unknown-flag", flag: "--wek" }),
    },
    {
      name: "a flag without its value",
      source: "report -p",
      want: err({ reason: "missing-value", flag: "-p" }),
    },
    {
      name: "a range from a day on",
      source: "report --from 2026-12-01",
      want: ok(report({ period: { kind: "between", from: at("2026-12-01T00:00:00"), to: null } })),
    },
    {
      name: "a range up to a day",
      source: "report --to=2026-12-05",
      want: ok(report({ period: { kind: "between", from: null, to: at("2026-12-05T00:00:00") } })),
    },
    {
      name: "a date tock can't read",
      source: "report --from=12/01",
      want: err({ reason: "bad-date", flag: "--from", value: "12/01" }),
    },
    {
      name: "an end date tock can't read",
      source: "report --from 2026-12-01 --to 12/05",
      want: err({ reason: "bad-date", flag: "--to", value: "12/05" }),
    },
    {
      name: "a single date tock can't read",
      source: "report --date yesterday",
      want: err({ reason: "bad-date", flag: "--date", value: "yesterday" }),
    },
    {
      name: "two relative periods",
      source: "report --today --week",
      want: err({ reason: "many-periods", periods: reportPeriods }),
    },
    {
      name: "a date and a range",
      source: "report --date 2026-12-01 --from 2026-11-01",
      want: err({ reason: "many-periods", periods: reportPeriods }),
    },
    {
      name: "a bare word",
      source: "report backend",
      want: err({ reason: "unexpected-argument", value: "backend" }),
    },
    { name: "an open quote", source: "report -p 'open", want: err({ reason: "unclosed-quote" }) },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(parseBlockQuery(tc.source), tc.want);
    });
  }
});
