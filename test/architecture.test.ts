import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, normalize, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, test } from "node:test";

/**
 * The dependency rule, checked on the imports themselves: everything points inward to core, the
 * services and adapters don't know each other, and only app/runtime names concrete adapters. A
 * port's name says which side implements it, and failures travel as Results, not exceptions.
 */
const SRC = join(import.meta.dirname, "..", "src");

/** Whether a folder has sources of its own. */
function holdsCode(dir: string): boolean {
  return (
    existsSync(dir) &&
    readdirSync(dir, { withFileTypes: true }).some(
      (entry) => entry.isFile() && entry.name.endsWith(".ts"),
    )
  );
}

/**
 * A file's unit, such as "core/models" or "app/runtime"; "main" for the entry point. An adapter
 * is the first folder with sources of its own, and the folders inside it are part of it. A
 * folder above it only groups adapters by kind: "adapters/repositories/sqlite".
 */
function unitOf(path: string): string {
  const parts = relative(SRC, path).split(/[\\/]/);
  if (parts.length === 1) {
    return "main";
  }
  const folders = parts.slice(0, -1);
  const depth =
    parts[0] === "adapters"
      ? folders.findIndex((_, at) => at > 0 && holdsCode(join(SRC, ...folders.slice(0, at + 1))))
      : 1;
  return folders.slice(0, depth < 1 ? folders.length : depth + 1).join("/");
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
const SHARED = new Set(["Observable", "Disposable", "Runnable"]);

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
  /(?:^|\n)\s*(?:import|export)\b[^"'`;]*?\bfrom\s+["']([^"']+)["']|(?:^|\n)\s*import\s+["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g;

/** What a file imports, statically or with import(). Comments are prose, and are left out. */
function imports(file: string): string[] {
  const code = readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  return [...code.matchAll(IMPORT)].map((match) => match[1] ?? match[2] ?? match[3] ?? "");
}

function relativeImports(file: string): string[] {
  return imports(file)
    .filter((specifier) => specifier.startsWith("."))
    .map((specifier) => normalize(join(dirname(file), specifier)));
}

/**
 * The dependencies a layer may import: the Result library and, for the services, the log
 * library, which they know by its type alone.
 */
const OPEN: Record<string, string[]> = {
  core: ["neverthrow"],
  services: ["neverthrow", "pino"],
};

/** An interface with its members, and a member that is a method or holds a function. */
const INTERFACE = /^(?:export )?interface (\w+)[^{]*\{([\s\S]*?)^\}/gm;
const METHOD = /^\s+(?:readonly )?\w+\??(?:<[^>]*>)?\(|:\s*(?:<[^>]*>)?\([^)]*\)\s*=>/m;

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

/**
 * The doc comments that sit on a member: indented, and not inside a function's body, where a
 * comment is a note on the code. Braces are counted line by line, as Prettier lays them out.
 */
function memberDocs(root: string): string[] {
  const body = /(\)\s*(:[^{}=]+)?|=>|\b(else|try|finally|do))\s*\{$/;
  return sources(root).flatMap((file) => {
    // One entry per open brace: whether it is a function's body, or inside one.
    const blocks: boolean[] = [];
    const found: string[] = [];
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((text, index) => {
        if (/^\s*(\/\*|\*)/.test(text)) {
          if (/^\s+\/\*\*/.test(text) && blocks.at(-1) !== true) {
            found.push(`${relative(root, file)}:${String(index + 1)}`);
          }
          return;
        }
        const code = text
          .replace(/(["'`])(?:\\.|(?!\1).)*\1/g, "")
          .replace(/\/\/.*$/, "")
          .trimEnd();
        for (const brace of code.matchAll(/[{}]/g)) {
          if (brace[0] === "}") {
            blocks.pop();
          } else {
            const opens = brace.index === code.length - 1 && body.test(code);
            blocks.push(blocks.at(-1) === true || opens);
          }
        }
      });
    return found;
  });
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
      name: "core and services import no dependency but the ones open to them",
      violations: () =>
        sources(SRC).flatMap((file) => {
          const open = OPEN[unitOf(file).split("/")[0] ?? ""];
          return open === undefined
            ? []
            : imports(file)
                .filter((specifier) => !specifier.startsWith(".") && !open.includes(specifier))
                .map((specifier) => `${relative(SRC, file)}: ${specifier}`);
        }),
    },
    {
      name: "a service never catches: it composes Results",
      violations: () =>
        linesOf(SRC, "")
          .filter((line) => line.at.startsWith("services") && /\bcatch\b/.test(line.text))
          .map((line) => line.at),
    },
    {
      name: "an interface with methods is a port, and lives in core, not in a service",
      violations: () =>
        sources(join(SRC, "services")).flatMap((file) =>
          [...readFileSync(file, "utf8").matchAll(INTERFACE)]
            .filter(
              (match) => !/(Deps|Options)$/.test(match[1] ?? "") && METHOD.test(match[2] ?? ""),
            )
            .map((match) => `${relative(SRC, file)}: ${match[1] ?? ""}`),
        ),
    },
    {
      name: "every port ends in Resolver, Repository, Gateway, Provider or Notifier",
      violations: () =>
        sources(join(SRC, "core", "ports")).flatMap((file) =>
          [...readFileSync(file, "utf8").matchAll(/^export (?:interface|type) (\w+)/gm)]
            .map((match) => match[1] ?? "")
            .filter(
              (name) =>
                !SHARED.has(name) &&
                !/\w(Resolver|Repository|Gateway|Provider|Notifier)$/.test(name),
            ),
        ),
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
      violations: () => memberDocs(SRC),
    },
    {
      name: "comments wrap at 100 columns, in tests too",
      violations: () =>
        [...src, ...linesOf(TEST, "test/")]
          .filter(
            (line) =>
              /^\s*(\/\*\*|\*|\/\/)/.test(line.text) &&
              line.text.length > COMMENT_WIDTH &&
              // A URL or a path alone on its line may run over.
              !/^\s*(\/\/|\*)\s*\S+$/.test(line.text),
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

/**
 * The coverage tool counts only the files some test loaded. Loading every file of core and
 * the services here makes one that no test reaches count as uncovered.
 */
describe("coverage", () => {
  test("every file of core and the services is loaded", async () => {
    const measured = [...sources(join(SRC, "core")), ...sources(join(SRC, "services"))];
    await Promise.all(measured.map((file) => import(pathToFileURL(file).href)));
    assert.ok(measured.length > 0);
  });
});
