import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { err, ok, ResultAsync, type Result } from "neverthrow";
import { tockError, type TockError } from "../../../src/core/errors/errors.ts";
import type { Activity } from "../../../src/core/models/activity.ts";
import type { ReportQuery } from "../../../src/core/models/block-query.ts";
import type { BlockReport, ReportFilter } from "../../../src/core/models/tracking.ts";
import type { ActivityResolver } from "../../../src/core/ports/ports.ts";
import { Reports } from "../../../src/services/activity/reports.ts";
import { activity, at } from "../../support/builders.ts";
import { FakeTime } from "../../support/fakes.ts";
import { mockOf } from "../../support/mocks.ts";

const logged = [activity()];
const locked = tockError("failed", "locked");
const today = { from: at("2026-12-02T00:00:00"), to: at("2026-12-02T00:00:00") };

function reportsOver(report: Result<Activity[], TockError>): {
  reports: Reports;
  filters: () => ReportFilter[];
} {
  const tracker = mockOf<ActivityResolver>();
  tracker.report.mock.mockImplementation(() => new ResultAsync(Promise.resolve(report)));
  return {
    reports: new Reports(tracker, new FakeTime(at("2026-12-02T12:00:00"))),
    filters: () => tracker.report.mock.calls.map((call) => call.arguments[0]),
  };
}

describe("Reports.forBlock", { concurrency: true }, () => {
  const query = (overrides: Partial<ReportQuery>): ReportQuery => ({
    kind: "report",
    period: { kind: "relative", name: "today" },
    project: "",
    description: "",
    summary: false,
    ...overrides,
  });
  const cases: {
    name: string;
    query: ReportQuery;
    notePath: string;
    report: Result<Activity[], TockError>;
    want: Result<BlockReport, TockError>;
    filter: ReportFilter;
  }[] = [
    {
      name: "an ordinary note counts the period from today",
      query: query({ project: "Backend" }),
      notePath: "Projects/Sprint.md",
      report: ok(logged),
      want: ok({ range: today, activities: logged }),
      filter: { ...today, project: "Backend", description: "" },
    },
    {
      name: "a daily note counts it from its own date",
      query: query({ period: { kind: "relative", name: "yesterday" } }),
      notePath: "Daily/2026-11-30.md",
      report: ok(logged),
      want: ok({
        range: { from: at("2026-11-29T00:00:00"), to: at("2026-11-29T00:00:00") },
        activities: logged,
      }),
      filter: {
        from: at("2026-11-29T00:00:00"),
        to: at("2026-11-29T00:00:00"),
        project: "",
        description: "",
      },
    },
    {
      name: "tock fails",
      query: query({}),
      notePath: "Projects/Sprint.md",
      report: err(locked),
      want: err(locked),
      filter: { ...today, project: "", description: "" },
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const { reports, filters } = reportsOver(tc.report);
      assert.deepEqual(await reports.forBlock(tc.query, tc.notePath), tc.want);
      assert.deepEqual(filters(), [tc.filter]);
    });
  }
});

describe("Reports.between", { concurrency: true }, () => {
  const week = { from: at("2026-11-30T00:00:00"), to: at("2026-12-06T00:00:00") };
  const cases: { name: string; report: Result<Activity[], TockError> }[] = [
    { name: "the days asked for, whole", report: ok(logged) },
    { name: "tock fails", report: err(locked) },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const { reports, filters } = reportsOver(tc.report);
      assert.deepEqual(await reports.between(week), tc.report);
      assert.deepEqual(filters(), [{ ...week, project: "", description: "" }]);
    });
  }
});
