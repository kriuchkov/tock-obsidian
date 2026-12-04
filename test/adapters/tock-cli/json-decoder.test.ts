import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { err, ok, type Result } from "neverthrow";
import {
  array,
  boolean,
  type DecodeError,
  field,
  integer,
  isoDate,
  nullable,
  object,
  optional,
  string,
} from "../../../src/adapters/tock-cli/json-decoder.ts";
import { at } from "../../support/builders.ts";

describe("json decoders", () => {
  const named = object<{ name: string; count: number }>({
    name: field("name", string),
    count: field("n", optional(integer, 0)),
  });
  const cases: {
    name: string;
    decode: () => Result<unknown, DecodeError>;
    want: Result<unknown, DecodeError>;
  }[] = [
    { name: "a string", decode: () => string("a", "$"), want: ok("a") },
    {
      name: "a number where a string goes",
      decode: () => string(1, "$.x"),
      want: err({ path: "$.x", expected: "a string" }),
    },
    {
      name: "a string where a boolean goes",
      decode: () => boolean("yes", "$"),
      want: err({ path: "$", expected: "true or false" }),
    },
    {
      name: "a fraction where a whole number goes",
      decode: () => integer(1.5, "$"),
      want: err({ path: "$", expected: "a whole number" }),
    },
    {
      name: "an ISO time",
      decode: () => isoDate("2026-12-02T10:00:00Z", "$"),
      want: ok(at("2026-12-02T10:00:00Z")),
    },
    {
      name: "a string that isn't a time",
      decode: () => isoDate("noon", "$"),
      want: err({ path: "$", expected: "an ISO 8601 time" }),
    },
    {
      name: "a missing optional value",
      decode: () => optional(string, "-")(undefined, "$"),
      want: ok("-"),
    },
    { name: "a null nullable value", decode: () => nullable(string)(null, "$"), want: ok(null) },
    { name: "an array", decode: () => array(integer)([1, 2], "$"), want: ok([1, 2]) },
    {
      name: "an array with a bad item, by its index",
      decode: () => array(integer)([1, "x"], "$"),
      want: err({ path: "$[1]", expected: "a whole number" }),
    },
    {
      name: "an object where an array goes",
      decode: () => array(integer)({}, "$"),
      want: err({ path: "$", expected: "an array" }),
    },
    {
      name: "an object, by its JSON keys",
      decode: () => named({ name: "tock", n: 2 }, "$"),
      want: ok({ name: "tock", count: 2 }),
    },
    {
      name: "an object missing a field",
      decode: () => named({ n: 2 }, "$"),
      want: err({ path: "$.name", expected: "a string" }),
    },
    {
      name: "an array where an object goes",
      decode: () => named([], "$"),
      want: err({ path: "$", expected: "an object" }),
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(tc.decode(), tc.want);
    });
  }
});
