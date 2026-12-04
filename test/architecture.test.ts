import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, normalize, relative } from "node:path";
import { describe, test } from "node:test";

/**
 * The dependency rule, checked on the imports themselves: everything points inward to core, the
 * services and adapters don't know each other, and only app/runtime names concrete adapters. A
 * port's name says which side implements it, and failures travel as Results, not exceptions.
 */
const SRC = join(import.meta.dirname, "..", "src");

/** A file's unit, such as "core/models" or "app/runtime"; "main" for the entry point. */
function unitOf(path: string): string {
  const parts = relative(SRC, path).split(/[\\/]/);
  return parts.length === 1 ? "main" : `${parts[0] ?? ""}/${parts[1] ?? ""}`;
}

/** What a unit may import besides itself. */
function allowed(from: string, to: string): boolean {
  const layer = from.split("/")[0] ?? "";
  const target = to.split("/")[0] ?? "";
  if (from === "main" || from === "app/runtime") {
    return true;
  }
  switch (layer) {
    case "core":
      return (
        {
          "core/errors": [] as string[],
          "core/models": ["core/errors"],
          "core/ports": ["core/errors", "core/models"],
        }[from]?.includes(to) ?? false
      );
    case "services":
      return target === "core" || (to === "services/shared" && from !== "services/shared");
    case "adapters":
    case "app":
      return target === "core";
    default:
      return false;
  }
}

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? sources(path) : entry.name.endsWith(".ts") ? [path] : [];
  });
}

/** Driving ports: a service implements them. */
const driving = (name: string): boolean => name.endsWith("Resolver");
/** Driven ports: an adapter implements them, or the delivery layer for a callback into the UI. */
const DRIVEN = /(Repository|Gateway|Provider|Notifier)$/;
/** Contracts in core/ports that aren't ports. */
const SHARED = new Set(["Observable", "Disposable"]);

/**
 * What a file implements: `implements` clauses, and objects typed as a port, `const x: Port = {`.
 */
function implemented(file: string): string[] {
  const text = readFileSync(file, "utf8");
  const clauses = [...text.matchAll(/\bimplements\s+([^{]+)\{/g)].flatMap((match) =>
    (match[1] ?? "").split(","),
  );
  const typed = [...text.matchAll(/^export const \w+: (\w+) = \{/gm)].map(
    (match) => match[1] ?? "",
  );
  return [...clauses, ...typed]
    .map((name) => name.replace(/<.*/s, "").trim())
    .filter((name) => name !== "");
}

const IMPORT =
  /(?:^|\n)\s*(?:import|export)\b[^"'`;]*?\bfrom\s+["']([^"']+)["']|(?:^|\n)\s*import\s+["']([^"']+)["']/g;

function imports(file: string): string[] {
  return [...readFileSync(file, "utf8").matchAll(IMPORT)].map(
    (match) => match[1] ?? match[2] ?? "",
  );
}

function relativeImports(file: string): string[] {
  return imports(file)
    .filter((specifier) => specifier.startsWith("."))
    .map((specifier) => normalize(join(dirname(file), specifier)));
}

/** The one package core and services may use: Result, which Rust has in its standard library. */
const RESULT_LIBRARY = "neverthrow";

/** The width comments are filled to; code lines may run longer. */
const COMMENT_WIDTH = 100;

const TEST = join(SRC, "..", "test");

/** Every line of the sources, with where it is and the line before it. */
function linesOf(root: string, prefix: string): { at: string; text: string; before: string }[] {
  return sources(root).flatMap((file) =>
    readFileSync(file, "utf8")
      .split("\n")
      .map((text, index, all) => ({
        at: `${prefix}${relative(root, file)}:${String(index + 1)}`,
        text,
        before: all[index - 1] ?? "",
      })),
  );
}

describe("architecture", () => {
  const cases: { name: string; violations: () => string[] }[] = [
    {
      name: "core is exactly models, ports and errors",
      violations: () => {
        const held = readdirSync(join(SRC, "core")).sort().join(", ");
        return held === "errors, models, ports" ? [] : [`core holds ${held}`];
      },
    },
    {
      name: "every import points inward",
      violations: () =>
        sources(SRC).flatMap((file) => {
          const from = unitOf(file);
          return relativeImports(file)
            .map(unitOf)
            .filter((to) => to !== from && !allowed(from, to))
            .map((to) => `${relative(SRC, file)}: ${from} → ${to}`);
        }),
    },
    {
      name: "core and services use no package but the Result library",
      violations: () =>
        sources(SRC)
          .filter((file) => ["core", "services"].includes(unitOf(file).split("/")[0] ?? ""))
          .flatMap((file) =>
            imports(file)
              .filter((specifier) => !specifier.startsWith(".") && specifier !== RESULT_LIBRARY)
              .map((specifier) => `${relative(SRC, file)}: ${specifier}`),
          ),
    },
    {
      name: "nothing above the adapters catches: a failure is a Result",
      violations: () =>
        linesOf(SRC, "")
          .filter((line) => !line.at.startsWith("adapters") && /\bcatch\b/.test(line.text))
          .map((line) => line.at),
    },
    {
      name: "every port ends in Resolver, Repository, Gateway, Provider or Notifier",
      violations: () => {
        const ports = readFileSync(join(SRC, "core", "ports", "ports.ts"), "utf8");
        const names = [...ports.matchAll(/^export interface (\w+)/gm)].map(
          (match) => match[1] ?? "",
        );
        return names.filter((name) => !SHARED.has(name) && !driving(name) && !DRIVEN.test(name));
      },
    },
    {
      name: "services implement driving ports; adapters and the delivery layer implement driven ones",
      violations: () =>
        sources(SRC).flatMap((file) => {
          const layer = unitOf(file).split("/")[0];
          return implemented(file)
            .filter((port) =>
              layer === "services"
                ? DRIVEN.test(port)
                : (layer === "adapters" || layer === "app") && driving(port),
            )
            .map((port) => `${relative(SRC, file)} implements ${port}`);
        }),
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(tc.violations(), []);
    });
  }
});

/** Comments say what the code can't: an interface's purpose, never its members one by one. */
describe("comments", () => {
  const src = linesOf(SRC, "");
  const cases: { name: string; violations: () => string[] }[] = [
    {
      name: "no doc comment on a field, a method or a union member",
      violations: () => src.filter((line) => /^\s+\/\*\*/.test(line.text)).map((line) => line.at),
    },
    {
      name: "comments wrap at 100 columns, in tests too",
      violations: () =>
        [...src, ...linesOf(TEST, "test/")]
          .filter(
            (line) => /^\s*(\/\*\*|\*|\/\/)/.test(line.text) && line.text.length > COMMENT_WIDTH,
          )
          .map((line) => line.at),
    },
    {
      name: "every interface says what it is for, except a bag of constructor arguments",
      violations: () =>
        src
          .filter((line) => {
            const name = /^(?:export )?interface (\w+)/.exec(line.text)?.[1];
            return (
              name !== undefined &&
              !/(Deps|Options)$/.test(name) &&
              !line.before.trimEnd().endsWith("*/")
            );
          })
          .map((line) => `${line.at} ${line.text}`),
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      assert.deepEqual(tc.violations(), []);
    });
  }
});
