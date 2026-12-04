import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { isRelated } from "../../../src/adapters/system/fs-watcher.ts";

describe("isRelated", () => {
  const cases: { name: string; file: string; watched: string; want: boolean }[] = [
    { name: "the data file itself", file: ".tock.txt", watched: ".tock.txt", want: true },
    { name: "sqlite's write-ahead log", file: "tock.db-wal", watched: "tock.db", want: true },
    {
      name: "sqlite's shared memory, which reads churn",
      file: "tock.db-shm",
      watched: "tock.db",
      want: false,
    },
    { name: "another file in the folder", file: ".zsh_history", watched: ".tock.txt", want: false },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.equal(isRelated(tc.file, tc.watched), tc.want);
    });
  }
});
