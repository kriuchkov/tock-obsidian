import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { err, ok, type Result, type ResultAsync } from "neverthrow";
import type { ProcessRunner } from "../../../src/adapters/tock-cli/process-runner.ts";
import { reportArgs, startArgs, TockCli } from "../../../src/adapters/tock-cli/tock-cli.ts";
import { tockError, type TockError } from "../../../src/core/errors/errors.ts";
import type { Activity } from "../../../src/core/models/activity.ts";
import type { StartRequest } from "../../../src/core/models/start-request.ts";
import type { TockInfo } from "../../../src/core/models/tock-info.ts";
import type { ReportFilter } from "../../../src/core/models/tracking.ts";
import { activity, at } from "../../support/builders.ts";
import { argv, runnerPrinting } from "../../support/process.ts";

// Shaped like tock's real output: RFC 3339 with nanoseconds, a duration string, no empty fields.
const RUNNING = `[
  {
    "description": "API implementation",
    "project": "Backend",
    "start_time": "2026-12-02T13:08:00.123456789+03:00",
    "tags": ["api"],
    "duration": "01:24:10"
  }
]`;
const running = activity({ start: at("2026-12-02T10:08:00.123Z"), tags: ["api"] });

const PD = '{"project":"p","description":"d","start_time":"2026-12-02T10:00:00Z"}';
const pd = activity({ project: "p", description: "d", start: at("2026-12-02T10:00:00Z") });

function cliOver(runner: ProcessRunner): TockCli {
  return new TockCli({ runner, binary: () => "/opt/homebrew/bin/tock" });
}

describe("TockCli.running", { concurrency: true }, () => {
  const cases: { name: string; printed: string; want: Activity | null }[] = [
    { name: "the running activity from `tock current`", printed: RUNNING, want: running },
    {
      name: "with its key, when tock prints one",
      printed:
        '[{"project":"p","description":"d","start_time":"2026-12-02T10:00:00Z","key":"2026-12-02-03"}]',
      want: { ...pd, key: "2026-12-02-03" },
    },
    { name: "tock's null is nothing running", printed: "null\n", want: null },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const runner = runnerPrinting(tc.printed);
      assert.deepEqual(await cliOver(runner).running(), ok(tc.want));
      assert.deepEqual(argv(runner), [["current", "--json"]]);
    });
  }
});

describe("TockCli.report", { concurrency: true }, () => {
  const filter: ReportFilter = {
    from: at("2026-12-01T12:00:00"),
    to: at("2026-12-02T12:00:00"),
    project: "",
    description: "",
  };
  const cases: { name: string; printed: string; want: Activity[] }[] = [
    { name: "the activities tock prints", printed: RUNNING, want: [running] },
    { name: "tock's null is an empty list", printed: "null", want: [] },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const runner = runnerPrinting(tc.printed);
      assert.deepEqual(await cliOver(runner).report(filter), ok(tc.want));
      assert.deepEqual(argv(runner), [
        ["report", "--json", "--from=2026-12-01", "--to=2026-12-02"],
      ]);
    });
  }
});

describe("reportArgs", () => {
  const cases: { name: string; filter: ReportFilter; want: string[] }[] = [
    {
      name: "whole local days, and the project",
      filter: {
        from: at("2026-11-18T23:30:00"),
        to: at("2026-12-02T00:10:00"),
        project: "Backend",
        description: "",
      },
      want: ["--from=2026-11-18", "--to=2026-12-02", "--project=Backend"],
    },
    {
      name: "an open start; a description that starts with a dash stays a value",
      filter: { from: null, to: at("2026-12-02T10:00:00"), project: "", description: "-x" },
      want: ["--to=2026-12-02", "--description=-x"],
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(reportArgs(tc.filter), tc.want);
    });
  }
});

describe("TockCli.start", { concurrency: true }, () => {
  const START = ["start", "--json", "--project=p", "--description=d"];
  const request = (overrides: Partial<StartRequest>): StartRequest => ({
    project: "p",
    description: "d",
    tags: [],
    note: "",
    at: null,
    ...overrides,
  });
  const KEPT = '{"project":"p","description":"d","start_time":"2026-12-02T10:00:00Z","notes":"n"}';
  const kept = { ...pd, notes: "n" };
  const cases: {
    name: string;
    request: StartRequest;
    printed: string[];
    want: Result<Activity, TockError>;
    argv: string[][];
  }[] = [
    {
      name: "without --time, reads the activity back and restores the note and tags tock dropped",
      request: request({ tags: ["api", "x"], note: "[[Daily]]" }),
      printed: [
        '{"project":"p","description":"d","start_time":"2026-12-02T10:00:42Z","notes":"[[Daily]]","tags":["api","x"]}',
        '[{"project":"p","description":"d","start_time":"2026-12-02T10:00:00Z","tags":["x"]}]',
        '{"project":"p","description":"d","start_time":"2026-12-02T10:00:00Z","notes":"[[Daily]]","tags":["x"]}',
        '{"project":"p","description":"d","start_time":"2026-12-02T10:00:00Z","notes":"[[Daily]]","tags":["x","api"]}',
      ],
      want: ok({ ...pd, notes: "[[Daily]]", tags: ["x", "api"] }),
      argv: [
        [...START, "--tag=api,x", "--note=[[Daily]]"],
        ["current", "--json"],
        ["note", "--json", "--", "[[Daily]]"],
        ["tag", "--json", "--", "api"],
      ],
    },
    {
      name: "a read back that kept everything changes nothing",
      request: request({ note: "n" }),
      printed: [KEPT, `[${KEPT}]`],
      want: ok(kept),
      argv: [
        [...START, "--note=n"],
        ["current", "--json"],
      ],
    },
    {
      name: "nothing to lose: one call",
      request: request({}),
      printed: [KEPT],
      want: ok(kept),
      argv: [START],
    },
    {
      name: "with --time tock keeps everything: one call",
      request: request({ note: "n", at: { hours: 9, minutes: 0 } }),
      printed: [KEPT],
      want: ok(kept),
      argv: [[...START, "--note=n", "--time=09:00"]],
    },
    {
      name: "the read back finds nothing running",
      request: request({ note: "n" }),
      printed: [KEPT, "null"],
      want: err(
        tockError("bad-output", "tock started an activity but doesn't report it as running."),
      ),
      argv: [
        [...START, "--note=n"],
        ["current", "--json"],
      ],
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const runner = runnerPrinting(...tc.printed);
      assert.deepEqual(await cliOver(runner).start(tc.request), tc.want);
      assert.deepEqual(argv(runner), tc.argv);
    });
  }
});

describe("startArgs", () => {
  const cases: { name: string; request: StartRequest; want: string[] }[] = [
    {
      name: "--flag=value, so values that start with a dash stay values",
      request: {
        project: "-ops",
        description: "--help me",
        tags: ["api", "review"],
        note: "[[Daily]]",
        at: { hours: 9, minutes: 5 },
      },
      want: [
        "--project=-ops",
        "--description=--help me",
        "--tag=api,review",
        "--note=[[Daily]]",
        "--time=09:05",
      ],
    },
    {
      name: "empty optional flags left out",
      request: { project: "p", description: "d", tags: [], note: "", at: null },
      want: ["--project=p", "--description=d"],
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(startArgs(tc.request), tc.want);
    });
  }
});

describe("TockCli.stop and continueLast", { concurrency: true }, () => {
  const cases: {
    name: string;
    call: (cli: TockCli) => ResultAsync<Activity, TockError>;
    argv: string[];
  }[] = [
    { name: "stop", call: (cli) => cli.stop(), argv: ["stop", "--json"] },
    {
      name: "continue the last activity",
      call: (cli) => cli.continueLast(),
      argv: ["continue", "--json"],
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const runner = runnerPrinting(PD);
      assert.deepEqual(await tc.call(cliOver(runner)), ok(pd));
      assert.deepEqual(argv(runner), [tc.argv]);
    });
  }
});

describe("TockCli.addNote", { concurrency: true }, () => {
  const cases: { name: string; text: string; key: string | null; argv: string[] }[] = [
    {
      name: "to the running activity; text that starts with a dash stays text",
      text: "--help",
      key: null,
      argv: ["note", "--json", "--", "--help"],
    },
    {
      name: "to a logged activity by its key",
      text: "Confirmed",
      key: "2026-12-02-01",
      argv: ["note", "--json", "--", "2026-12-02-01", "Confirmed"],
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const runner = runnerPrinting(PD);
      assert.deepEqual(await cliOver(runner).addNote(tc.text, tc.key), ok(pd));
      assert.deepEqual(argv(runner), [tc.argv]);
    });
  }
});

describe("TockCli.addTags", { concurrency: true }, () => {
  const cases: { name: string; tags: string[]; key: string | null; argv: string[] }[] = [
    {
      name: "to the running activity; a tag that starts with a dash stays a tag",
      tags: ["-x", "api"],
      key: null,
      argv: ["tag", "--json", "--", "-x", "api"],
    },
    {
      name: "to a logged activity by its key",
      tags: ["review"],
      key: "2026-12-02-01",
      argv: ["tag", "--json", "--", "2026-12-02-01", "review"],
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const runner = runnerPrinting(PD);
      assert.deepEqual(await cliOver(runner).addTags(tc.tags, tc.key), ok(pd));
      assert.deepEqual(argv(runner), [tc.argv]);
    });
  }
});

describe("TockCli.info", { concurrency: true }, () => {
  const cases: { name: string; printed: string; want: TockInfo }[] = [
    {
      name: "tock's settings from `tock config`",
      printed:
        '{"version":"2.4.0","backend":"sqlite","config_file":"","data_path":"/db","notes_path":"","reminders_path":""}',
      want: {
        version: "2.4.0",
        backend: "sqlite",
        dataPath: "/db",
        notesPath: "",
        remindersPath: "",
      },
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const runner = runnerPrinting(tc.printed);
      assert.deepEqual(await cliOver(runner).info(), ok(tc.want));
      assert.deepEqual(argv(runner), [["config", "--json"]]);
    });
  }
});
