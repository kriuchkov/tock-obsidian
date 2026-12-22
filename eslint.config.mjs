import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

// Frameworks each layer may not see. Which layer imports which is checked by test/architecture.test.ts.
const banned = (files, groups, message) => ({
  files,
  rules: {
    "no-restricted-imports": ["error", { patterns: [{ group: groups, message }] }],
  },
});

export default defineConfig(
  { ignores: ["node_modules/", "main.js", "*.mjs", "scripts/"] },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/explicit-module-boundary-types": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      // A ResultAsync is a thenable: one left unused drops its error, as an unused Result would in Rust.
      "@typescript-eslint/no-floating-promises": ["error", { checkThenables: true }],
      "no-console": "error",
      eqeqeq: "error",
    },
  },
  {
    files: ["test/**"],
    rules: {
      // node:test's describe/test return promises the runner already tracks.
      "@typescript-eslint/no-floating-promises": [
        "error",
        {
          checkThenables: true,
          allowForKnownSafeCalls: [{ from: "package", package: "node:test", name: ["describe", "suite", "test", "it"] }],
        },
      ],
    },
  },
  {
    // The clock, randomness and timers reach core and the services through ports.
    files: ["src/core/**", "src/services/**"],
    rules: {
      "no-restricted-globals": ["error", "setTimeout", "setInterval", "setImmediate", "fetch"],
      "no-restricted-properties": [
        "error",
        { object: "Date", property: "now", message: "take the time from a TimeProvider" },
        { object: "Math", property: "random", message: "take it from a RandomProvider" },
      ],
      // With an argument it only converts a time that is already there.
      "no-restricted-syntax": [
        "error",
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: "take the time from a TimeProvider",
        },
      ],
    },
  },
  banned(["src/core/**", "src/services/**"], ["obsidian", "@codemirror/*", "node:*"], "core and services are plain TypeScript: no Obsidian or Node"),
  banned(["src/adapters/tock-cli/**", "src/adapters/system/**"], ["obsidian", "@codemirror/*"], "these adapters run on Node, without Obsidian"),
  banned(["src/adapters/obsidian/**", "src/app/obsidian/**"], ["node:*"], "Obsidian code goes through ports for anything Node does"),
);
