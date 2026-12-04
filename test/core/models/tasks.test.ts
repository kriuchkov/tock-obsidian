import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Activity } from "../../../src/core/models/activity.ts";
import {
  blockIdEdit,
  blockLink,
  hasBlockTask,
  hasOwnBlockId,
  isTaskRunning,
  linkedBlockIds,
  newBlockId,
  parseTaskLine,
  plainText,
  taskControls,
  taskTimes,
  timeByBlock,
  type LineEdit,
  type TaskControls,
  type TaskLine,
} from "../../../src/core/models/tasks.ts";
import { activity, at } from "../../support/builders.ts";

function task(line: string): TaskLine {
  const parsed = parseTaskLine(line);
  assert.ok(parsed !== null, line);
  return parsed;
}

const now = at("2026-12-02T12:00:00");
const log = [
  activity({
    notes: `Started from ${blockLink("Backend", "tock-aaaa")}`,
    start: at("2026-12-01T09:00:00"),
    end: at("2026-12-01T10:00:00"),
  }),
  activity({
    notes: "[[Sprint#^tock-aaaa|again]] and [[Sprint#^tock-bbbb]]",
    start: at("2026-12-02T09:00:00"),
    end: at("2026-12-02T09:30:00"),
  }),
  activity({
    notes: "[[Backend#Heading]] [[Backend]]",
    start: at("2026-12-02T10:00:00"),
    end: at("2026-12-02T10:10:00"),
  }),
  activity({ notes: "[[Backend#^tock-bbbb]]", start: at("2026-12-02T11:00:00") }),
];
const minutes = (map: ReadonlyMap<string, number>): [string, number][] =>
  [...map].map(([id, ms]) => [id, ms / 60_000]);

describe("parseTaskLine", () => {
  const full = "  - [ ] Pagination for [[Backend|the API]] #api #review/code ^tock-7m1q";
  const issues = "* [ ] Read #128 and #1a issue";
  const cases: { name: string; line: string; want: TaskLine | null }[] = [
    {
      name: "the text, the tags and our block id",
      line: full,
      want: {
        checked: false,
        description: "Pagination for the API",
        tags: ["api", "review/code"],
        blockId: "tock-7m1q",
        textEnd: full.indexOf(" ^tock"),
      },
    },
    {
      name: "a numbered done task with a user's own block id and trailing spaces",
      line: "1. [x] Ship it   ^release  ",
      want: {
        checked: true,
        description: "Ship it",
        tags: [],
        blockId: "release",
        textEnd: "1. [x] Ship it".length,
      },
    },
    {
      name: "an issue number isn't a tag",
      line: issues,
      want: {
        checked: false,
        description: "Read #128 and issue",
        tags: ["1a"],
        blockId: null,
        textEnd: issues.length,
      },
    },
    {
      name: "trailing spaces after the text",
      line: "- [ ] Plain  ",
      want: {
        checked: false,
        description: "Plain",
        tags: [],
        blockId: null,
        textEnd: "- [ ] Plain".length,
      },
    },
    { name: "a list item that isn't a task", line: "- Not a task", want: null },
    { name: "a box without a bullet", line: "[ ] no bullet", want: null },
    { name: "a bullet without a space", line: "-[ ] no space", want: null },
    { name: "text with a block id", line: "Text ^tock-1234", want: null },
    { name: "empty", line: "", want: null },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(parseTaskLine(tc.line), tc.want);
    });
  }
});

describe("plainText", () => {
  const cases: { name: string; markdown: string; want: string }[] = [
    {
      name: "links become their visible text",
      markdown: "See [[Notes/Plan]] and [docs](https://x.y/z)  now",
      want: "See Notes/Plan and docs now",
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(plainText(tc.markdown), tc.want);
    });
  }
});

describe("hasBlockTask", () => {
  const cases: { name: string; lines: string[]; want: boolean }[] = [
    {
      name: "a task with a block id",
      lines: ["# Plan", "- [ ] Draft", "1. [x] Ship it ^release"],
      want: true,
    },
    {
      name: "tasks without one, and block ids off tasks",
      lines: ["- [ ] Draft", "Text ^tock-1234", "- Not a task ^tock-1234", ""],
      want: false,
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(hasBlockTask(tc.lines), tc.want);
    });
  }
});

describe("newBlockId", () => {
  const cases: { name: string; values: number[]; want: string }[] = [
    { name: "tock-prefixed base-36", values: [0, 0.5, 0.999, 0.1], want: "tock-0iz3" },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      const values = [...tc.values];
      assert.equal(
        newBlockId(() => values.shift() ?? 0),
        tc.want,
      );
    });
  }
});

describe("linkedBlockIds", () => {
  const cases: { name: string; notes: string; want: string[] }[] = [
    {
      name: "only block links count, each id once",
      notes: "[[a#^x]] [[b#^x]] [[c#^y|alias]] [[d#h]] [[e]]",
      want: ["x", "y"],
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(linkedBlockIds(tc.notes), tc.want);
    });
  }
});

describe("timeByBlock", () => {
  const cases: { name: string; activities: Activity[]; want: [string, number][] }[] = [
    {
      name: "each block's time, the running activity included",
      activities: log,
      want: [
        ["tock-aaaa", 90],
        ["tock-bbbb", 90],
      ],
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(minutes(timeByBlock(tc.activities, now)), tc.want);
    });
  }
});

describe("taskTimes", () => {
  const cases: { name: string; activities: Activity[]; want: [string, number][] }[] = [
    {
      name: "the running activity is left out, so its chip can count on from its start",
      activities: log,
      want: [
        ["tock-aaaa", 90],
        ["tock-bbbb", 30],
      ],
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(minutes(taskTimes(tc.activities, now)), tc.want);
    });
  }
});

const running = activity({ notes: "[[Sprint#^tock-aaaa]]", start: at("2026-12-02T13:00:00") });

describe("isTaskRunning", () => {
  const cases: { name: string; line: string; running: Activity | null; want: boolean }[] = [
    {
      name: "the running activity links the task's block",
      line: "- [ ] API ^tock-aaaa",
      running,
      want: true,
    },
    { name: "it links another block", line: "- [ ] API ^tock-bbbb", running, want: false },
    { name: "the task has no block id", line: "- [ ] API", running, want: false },
    { name: "nothing runs", line: "- [ ] API ^tock-aaaa", running: null, want: false },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(isTaskRunning(task(tc.line), tc.running), tc.want);
    });
  }
});

describe("taskControls", () => {
  const finished = new Map([["tock-aaaa", 45 * 60_000]]);
  const cases: { name: string; line: string; running: Activity | null; want: TaskControls }[] = [
    {
      name: "■ and a running timer on the running task, even when checked",
      line: "- [x] API ^tock-aaaa",
      running,
      want: { button: "stop", finishedMs: 45 * 60_000, since: running.start },
    },
    {
      name: "▶ on an open task, with its tracked time",
      line: "- [ ] API ^tock-aaaa",
      running: null,
      want: { button: "start", finishedMs: 45 * 60_000, since: null },
    },
    {
      name: "nothing on a done task",
      line: "- [x] API ^tock-cccc",
      running: null,
      want: { button: null, finishedMs: 0, since: null },
    },
    {
      name: "▶ on a new task while another runs",
      line: "- [ ] New",
      running,
      want: { button: "start", finishedMs: 0, since: null },
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(taskControls(task(tc.line), tc.running, finished), tc.want);
    });
  }
});

describe("blockIdEdit", () => {
  const line = "- [ ] Pagination #api   ";
  const cases: { name: string; line: string; id: string; want: LineEdit; edited: string }[] = [
    {
      name: "the id goes right after the text, in place of what followed it",
      line,
      id: "tock-7m1q",
      want: { from: "- [ ] Pagination #api".length, to: line.length, insert: " ^tock-7m1q" },
      edited: "- [ ] Pagination #api ^tock-7m1q",
    },
    {
      name: "a line that isn't a task gets the id at its end",
      line: "Notes",
      id: "tock-7m1q",
      want: { from: 5, to: 5, insert: " ^tock-7m1q" },
      edited: "Notes ^tock-7m1q",
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      const edit = blockIdEdit(tc.line, tc.id);
      assert.deepEqual(edit, tc.want);
      assert.equal(tc.line.slice(0, edit.from) + edit.insert + tc.line.slice(edit.to), tc.edited);
    });
  }
});

describe("hasOwnBlockId", () => {
  const cases: { name: string; line: string; want: boolean }[] = [
    { name: "the plugin's own id may be hidden", line: "- [ ] API ^tock-aaaa", want: true },
    { name: "a user's own id may not", line: "- [ ] API ^release", want: false },
    { name: "no id", line: "- [ ] API", want: false },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(hasOwnBlockId(task(tc.line)), tc.want);
    });
  }
});
