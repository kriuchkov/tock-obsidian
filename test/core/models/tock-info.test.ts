import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  watchTargets,
  type TockInfo,
  type WatchTarget,
} from "../../../src/core/models/tock-info.ts";
import { sampleInfo } from "../../support/builders.ts";

describe("watchTargets", () => {
  const cases: { name: string; info: TockInfo; want: WatchTarget[] }[] = [
    {
      name: "a file backend: the data file and the sidecars",
      info: sampleInfo,
      want: [
        { path: "/home/user/.tock.txt", kind: "file" },
        { path: "/home/user/.tock/notes", kind: "directory" },
        { path: "/home/user/.tock/reminders.yaml", kind: "file" },
      ],
    },
    {
      name: "timewarrior: its data folder",
      info: {
        ...sampleInfo,
        backend: "timewarrior",
        dataPath: "/tw",
        notesPath: "",
        remindersPath: "",
      },
      want: [{ path: "/tw", kind: "directory" }],
    },
    {
      name: "sqlite: the database, with no sidecars",
      info: { ...sampleInfo, backend: "sqlite", dataPath: "/db", notesPath: "", remindersPath: "" },
      want: [{ path: "/db", kind: "file" }],
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(watchTargets(tc.info), tc.want);
    });
  }
});
