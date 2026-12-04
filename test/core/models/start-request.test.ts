import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { err, ok, type Result } from "neverthrow";
import type { Activity } from "../../../src/core/models/activity.ts";
import {
  parseTags,
  startAgainRequest,
  validateStartDraft,
  type StartDraft,
  type StartDraftError,
  type StartRequest,
} from "../../../src/core/models/start-request.ts";
import { activity, at } from "../../support/builders.ts";

describe("parseTags", () => {
  const cases: { name: string; text: string; want: string[] }[] = [
    {
      name: "strips #, splits on spaces and commas, drops repeats",
      text: "#api, review  #api,perf",
      want: ["api", "review", "perf"],
    },
    { name: "blank", text: "  ", want: [] },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(parseTags(tc.text), tc.want);
    });
  }
});

describe("validateStartDraft", () => {
  const draft: StartDraft = {
    project: "Backend",
    description: "Pagination",
    tags: "",
    note: "",
    at: null,
  };
  const cases: {
    name: string;
    draft: StartDraft;
    want: Result<StartRequest, readonly StartDraftError[]>;
  }[] = [
    {
      name: "a complete draft, trimmed",
      draft: {
        project: " Backend ",
        description: "Pagination",
        tags: "#api",
        note: "[[Backend]]",
        at: "9:30",
      },
      want: ok({
        project: "Backend",
        description: "Pagination",
        tags: ["api"],
        note: "[[Backend]]",
        at: { hours: 9, minutes: 30 },
      }),
    },
    {
      name: "no time starts now",
      draft,
      want: ok({ project: "Backend", description: "Pagination", tags: [], note: "", at: null }),
    },
    {
      name: "project and description are required, so tock never opens its picker",
      draft: { project: " ", description: "", tags: "", note: "", at: "25:00" },
      want: err(["project-required", "description-required", "invalid-time"]),
    },
    {
      name: "a blank time is a time left out, not now",
      draft: { ...draft, at: "  " },
      want: err(["invalid-time"]),
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(validateStartDraft(tc.draft), tc.want);
    });
  }
});

describe("startAgainRequest", () => {
  const cases: { name: string; activity: Activity; want: StartRequest }[] = [
    {
      name: "the same project, description and tags, from now, without the notes",
      activity: activity({
        tags: ["api"],
        notes: "[[Sprint]]",
        end: at("2026-12-02T14:00:00"),
        key: "2026-12-02-01",
      }),
      want: {
        project: "Backend",
        description: "API implementation",
        tags: ["api"],
        note: "",
        at: null,
      },
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(startAgainRequest(tc.activity), tc.want);
    });
  }
});
