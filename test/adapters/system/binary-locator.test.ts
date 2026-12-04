import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { candidatePaths, firstUsable } from "../../../src/adapters/system/binary-locator.ts";

describe("candidatePaths", () => {
  const cases: { name: string; home: string; pathVariable: string; want: string[] }[] = [
    {
      name: "install folders before PATH, each once, empty entries skipped",
      home: "/Users/me",
      pathVariable: "/usr/bin:/opt/homebrew/bin::/Users/me/bin",
      want: [
        "/opt/homebrew/bin/tock",
        "/usr/local/bin/tock",
        "/Users/me/go/bin/tock",
        "/Users/me/.local/bin/tock",
        "/usr/bin/tock",
        "/Users/me/bin/tock",
      ],
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(candidatePaths(tc.home, tc.pathVariable), tc.want);
    });
  }
});

describe("firstUsable", { concurrency: true }, () => {
  const usable = (path: string): Promise<boolean> => Promise.resolve(path.startsWith("/b"));
  const cases: { name: string; paths: string[]; want: string | null }[] = [
    {
      name: "the first usable path, in order",
      paths: ["/a/tock", "/b/tock", "/bb/tock"],
      want: "/b/tock",
    },
    { name: "none usable", paths: ["/a/tock"], want: null },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      assert.equal(await firstUsable(tc.paths, usable), tc.want);
    });
  }
});
