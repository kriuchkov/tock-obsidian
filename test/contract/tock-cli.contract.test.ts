import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, describe, test, type TestContext } from "node:test";
import { err, type Result, type ResultAsync } from "neverthrow";
import {
  clockTimeOf,
  formatClockTime,
  formatDay,
  isSameDay,
} from "../../src/core/models/calendar.ts";
import { NodeProcessRunner } from "../../src/adapters/tock-cli/process-runner.ts";
import { TockCli } from "../../src/adapters/tock-cli/tock-cli.ts";
import { TockReminders } from "../../src/adapters/tock-cli/tock-reminders.ts";
import type { TockError, TockErrorKind } from "../../src/core/errors/errors.ts";

// Runs the adapter against a real tock binary: TOCK_BIN=/path/to/tock npm test.
// HOME and the data file point into a temp folder, so your own log is never touched.
// Each test gets its own folder: the file backend keeps whole minutes and its notes sit next
// to the data file, so activities of two tests started in the same minute would mix.
const bin = process.env["TOCK_BIN"] ?? "";

const BACKENDS = [
  { backend: "file", pathVariable: "TOCK_FILE", fileName: "tock.txt", sidecars: true },
  { backend: "sqlite", pathVariable: "TOCK_SQLITE_PATH", fileName: "tock.db", sidecars: false },
] as const;

const ENV_KEYS = ["HOME", "TOCK_BACKEND", "TOCK_FILE", "TOCK_SQLITE_PATH", "TOCK_CONFIG"];

/** `minutes` whole minutes back, as `--time` takes it; skips the test across midnight. */
function minutesAgo(t: TestContext, minutes: number): Date | null {
  const now = new Date();
  const earlier = new Date(now.getTime() - minutes * 60_000);
  if (!isSameDay(earlier, now)) {
    t.skip("that was yesterday");
    return null;
  }
  return earlier;
}

async function kindOf<T>(call: ResultAsync<T, TockError>): Promise<Result<T, TockErrorKind>> {
  return (await call).mapErr((error) => error.kind);
}

for (const { backend, pathVariable, fileName, sidecars } of BACKENDS) {
  describe(
    `tock CLI contract (${backend})`,
    { skip: bin === "" ? "set TOCK_BIN to run" : false },
    () => {
      let home = "";
      let dir = "";
      let dataPath = "";
      let runs = 0;
      const saved = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));
      const runner = new NodeProcessRunner();
      const cli = new TockCli({ runner, binary: () => bin });
      const reminders = new TockReminders({ runner, binary: () => bin });
      // Adds a reminder for today at `due` (whole minutes) the way a user would.
      const addReminder = async (title: string, due: Date, project: string): Promise<void> => {
        const projectArgs = project === "" ? [] : [`--project=${project}`];
        const args = [
          "remind",
          "add",
          title,
          `--at=${formatClockTime(clockTimeOf(due))}`,
          ...projectArgs,
        ];
        (await runner.run(bin, args, { timeoutMs: 10_000 }))._unsafeUnwrap();
      };

      before(async () => {
        home = await mkdtemp(join(tmpdir(), "tock-obsidian-"));
        for (const key of ENV_KEYS) {
          Reflect.deleteProperty(process.env, key);
        }
        process.env["HOME"] = home;
        process.env["TOCK_BACKEND"] = backend;
      });

      beforeEach(async () => {
        runs += 1;
        dir = join(home, String(runs));
        await mkdir(dir);
        dataPath = join(dir, fileName);
        process.env[pathVariable] = dataPath;
      });

      after(async () => {
        for (const [key, value] of saved) {
          if (value === undefined) {
            Reflect.deleteProperty(process.env, key);
          } else {
            process.env[key] = value;
          }
        }
        await rm(home, { recursive: true, force: true });
      });

      test("config reports the data path and its sidecars", async (t) => {
        const result = await cli.info();
        if (result.isErr()) {
          assert.equal(result.error.kind, "unsupported");
          t.skip("this tock has no `config`");
          return;
        }
        const info = result.value;
        assert.equal(info.backend, backend);
        assert.equal(info.dataPath, dataPath);
        assert.equal(info.notesPath, sidecars ? join(dir, ".tock", "notes") : "");
        assert.equal(info.remindersPath, sidecars ? join(dir, ".tock", "reminders.yaml") : "");
      });

      // Starts a minute back: report drops activities of no length.
      test("start --time, current, stop, report and continue round-trip", async (t) => {
        const minuteAgo = minutesAgo(t, 1);
        if (minuteAgo === null) {
          return;
        }
        assert.equal((await cli.running())._unsafeUnwrap(), null);

        const started = (
          await cli.start({
            project: "-ops",
            description: "Plugin contract",
            tags: ["api", "review"],
            note: "[[Daily]]",
            at: clockTimeOf(minuteAgo),
          })
        )._unsafeUnwrap();
        assert.equal(started.project, "-ops");
        assert.deepEqual([...started.tags].sort(), ["api", "review"]);
        assert.equal(started.end, null);

        const running = (await cli.running())._unsafeUnwrap();
        assert.equal(running?.description, "Plugin contract");
        assert.equal(running.notes, "[[Daily]]");

        const stopped = (await cli.stop())._unsafeUnwrap();
        assert.notEqual(stopped.end, null);
        assert.equal((await cli.running())._unsafeUnwrap(), null);

        const today = new Date();
        const log = (
          await cli.report({ from: today, to: today, project: "", description: "" })
        )._unsafeUnwrap();
        assert.equal(log.length, 1);
        assert.equal(log[0]?.notes, "[[Daily]]");

        const continued = (await cli.continueLast())._unsafeUnwrap();
        assert.equal(continued.description, "Plugin contract");
        (await cli.stop())._unsafeUnwrap();
      });

      test("report filters by project and description", async (t) => {
        const twoAgo = minutesAgo(t, 2);
        const oneAgo = minutesAgo(t, 1);
        if (twoAgo === null || oneAgo === null) {
          return;
        }
        (
          await cli.start({
            project: "-ops",
            description: "Deploy",
            tags: [],
            note: "",
            at: clockTimeOf(twoAgo),
          })
        )._unsafeUnwrap();
        (
          await cli.start({
            project: "Backend",
            description: "Review",
            tags: [],
            note: "",
            at: clockTimeOf(oneAgo),
          })
        )._unsafeUnwrap();
        (await cli.stop())._unsafeUnwrap();
        const today = new Date();
        const byProject = (
          await cli.report({ from: today, to: today, project: "-ops", description: "" })
        )._unsafeUnwrap();
        const byDescription = (
          await cli.report({ from: null, to: null, project: "", description: "Review" })
        )._unsafeUnwrap();
        assert.deepEqual(
          byProject.map((activity) => activity.description),
          ["Deploy"],
        );
        assert.deepEqual(
          byDescription.map((activity) => activity.project),
          ["Backend"],
        );
      });

      test("note and tag change the running activity; text may start with a dash", async () => {
        (
          await cli.start({ project: "p", description: "notes", tags: [], note: "", at: null })
        )._unsafeUnwrap();
        (await cli.addNote("--first", null))._unsafeUnwrap();
        const noted = (await cli.addNote("[[Second]]", null))._unsafeUnwrap();
        const tagged = (await cli.addTags(["-x", "api"], null))._unsafeUnwrap();
        (await cli.stop())._unsafeUnwrap();
        assert.match(noted.notes, /^--first\s+\[\[Second\]\]$/);
        assert.deepEqual([...tagged.tags].sort(), ["-x", "api"]);
      });

      test("keys from report reach finished activities, also ones clipped to the range", async (t) => {
        const twoAgo = minutesAgo(t, 2);
        const oneAgo = minutesAgo(t, 1);
        if (twoAgo === null || oneAgo === null) {
          return;
        }
        (
          await cli.start({
            project: "p",
            description: "first",
            tags: [],
            note: "",
            at: clockTimeOf(twoAgo),
          })
        )._unsafeUnwrap();
        (
          await cli.start({
            project: "p",
            description: "second",
            tags: [],
            note: "",
            at: clockTimeOf(oneAgo),
          })
        )._unsafeUnwrap();
        (await cli.stop())._unsafeUnwrap();
        const today = new Date();
        const [first] = (
          await cli.report({ from: today, to: today, project: "", description: "" })
        )._unsafeUnwrap();
        if (first?.key === null) {
          t.skip("this tock doesn't print keys");
          return;
        }
        assert.ok(first);
        assert.match(first.key, /^\d{4}-\d{2}-\d{2}-\d+$/);
        const noted = (await cli.addNote("--keyed", first.key))._unsafeUnwrap();
        const tagged = (await cli.addTags(["-x"], first.key))._unsafeUnwrap();
        assert.equal(noted.description, "first");
        assert.equal(noted.notes, "--keyed");
        assert.deepEqual(tagged.tags, ["-x"]);
      });

      // Older tock drops these on the file backend; the adapter puts them back.
      test("notes and tags given to start survive without --time", async () => {
        const started = (
          await cli.start({
            project: "p",
            description: "notes",
            tags: ["api"],
            note: "[[Daily]]",
            at: null,
          })
        )._unsafeUnwrap();
        const running = (await cli.running())._unsafeUnwrap();
        (await cli.stop())._unsafeUnwrap();
        assert.equal(started.notes, "[[Daily]]");
        assert.equal(running?.notes, "[[Daily]]");
        assert.deepEqual(running.tags, ["api"]);
      });

      test("reminders: list, snooze, done, and start with and without their own project", async (t) => {
        const soon = new Date(Date.now() + 30 * 60_000);
        if (!isSameDay(soon, new Date())) {
          t.skip("half an hour on is tomorrow");
          return;
        }
        await addReminder("Team sync", soon, "Work");
        await addReminder("Call bank", soon, "");
        const listed = (await reminders.list("today"))._unsafeUnwrap();
        assert.deepEqual(
          listed.map((occurrence) => [occurrence.title, occurrence.project, occurrence.status]),
          [
            ["Team sync", "Work", "pending"],
            ["Call bank", "", "pending"],
          ],
        );
        const [sync, bank] = listed;
        assert.ok(sync && bank);
        const day = formatDay(sync.due);
        assert.equal((await reminders.snooze(sync.id, day))._unsafeUnwrap().status, "snoozed");
        assert.equal((await reminders.done(sync.id, day))._unsafeUnwrap().status, "done");

        assert.deepEqual(await kindOf(reminders.start(bank.id, day, null)), err("failed"));
        const started = (await reminders.start(bank.id, day, "-errands"))._unsafeUnwrap();
        assert.deepEqual([started.project, started.description], ["-errands", "Call bank"]);
        assert.equal((await cli.running())._unsafeUnwrap()?.description, "Call bank");
        (await cli.stop())._unsafeUnwrap();
      });

      test("reminder alerts and the menu bar app's state, when this tock has them", async (t) => {
        const minuteAgo = minutesAgo(t, 1);
        if (minuteAgo === null) {
          return;
        }
        await addReminder("Due now", minuteAgo, "Work");
        const alerts = await reminders.alerts();
        if (alerts.isErr()) {
          assert.equal(alerts.error.kind, "unsupported");
          t.skip("this tock has no `remind alerts`");
          return;
        }
        assert.deepEqual(
          alerts.value.map((alert) => [alert.title, alert.day]),
          [["Due now", formatDay(minuteAgo)]],
        );
        assert.equal(typeof (await reminders.trayRunning())._unsafeUnwrap(), "boolean");
      });

      describe("tock's errors come back classified", () => {
        const missing = new TockCli({ runner, binary: () => join(home, "no-such-tock") });
        const cases: {
          name: string;
          call: () => ResultAsync<unknown, TockError>;
          want: TockErrorKind;
        }[] = [
          { name: "tock's own error: nothing to stop", call: () => cli.stop(), want: "failed" },
          { name: "no binary at the path", call: () => missing.running(), want: "not-found" },
        ];

        for (const tc of cases) {
          test(tc.name, async () => {
            assert.deepEqual(await kindOf(tc.call()), err(tc.want));
          });
        }
      });
    },
  );
}
