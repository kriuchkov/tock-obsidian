import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { colorSlot, noteDay, noteLink, projectName } from "../../../src/core/models/notes.ts";
import { at } from "../../support/builders.ts";

describe("projectName", () => {
  const cases: { name: string; value: unknown; want: string | null }[] = [
    { name: "text, trimmed", value: " Backend ", want: "Backend" },
    { name: "missing", value: undefined, want: null },
    { name: "null", value: null, want: null },
    { name: "empty", value: "", want: null },
    { name: "blank", value: "  ", want: null },
    { name: "a number", value: 42, want: null },
    { name: "a list", value: ["Backend"], want: null },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(projectName(tc.value), tc.want);
    });
  }
});

describe("noteLink", () => {
  const cases: { name: string; linktext: string; want: string }[] = [
    { name: "a wikilink to the note", linktext: "Projects/Sprint", want: "[[Projects/Sprint]]" },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(noteLink(tc.linktext), tc.want);
    });
  }
});

describe("noteDay", () => {
  const cases: { name: string; path: string; want: Date | null }[] = [
    {
      name: "a daily note's name is its day",
      path: "Daily/2026-12-02.md",
      want: at("2026-12-02T00:00:00"),
    },
    { name: "a note named otherwise", path: "Projects/Backend.md", want: null },
    { name: "a name that only starts with a date", path: "2026-12-02 standup.md", want: null },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(noteDay(tc.path), tc.want);
    });
  }
});

describe("colorSlot", () => {
  // Pinned, so a project keeps its color from one version to the next; the slots differ.
  const cases: { name: string; project: string; want: number }[] = [
    { name: "Backend", project: "Backend", want: 5 },
    { name: "tock", project: "tock", want: 4 },
    { name: "Meetings", project: "Meetings", want: 6 },
    { name: "Work", project: "Work", want: 0 },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(colorSlot(tc.project, 7), tc.want);
    });
  }
});
