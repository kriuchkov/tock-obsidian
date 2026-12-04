import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { DEFAULT_SETTINGS, type Settings } from "../../../src/core/models/settings.ts";
import type { BinaryGateway, SettingsRepository } from "../../../src/core/ports/ports.ts";
import { SettingsService } from "../../../src/services/session/settings.ts";
import { mockOf, type Mocked } from "../../support/mocks.ts";

/** SettingsService with its ports, loaded from what the row has stored. */
interface Harness {
  readonly service: SettingsService;
  readonly repository: Mocked<SettingsRepository>;
  readonly locator: Mocked<BinaryGateway>;
}

const homebrew = "/opt/homebrew/bin/tock";

async function harness(stored: unknown): Promise<Harness> {
  const repository = mockOf<SettingsRepository>();
  repository.load.mock.mockImplementation(() => Promise.resolve(stored));
  repository.save.mock.mockImplementation(() => Promise.resolve());
  const locator = mockOf<BinaryGateway>();
  const service = new SettingsService(repository, locator);
  await service.load();
  return { service, repository, locator };
}

describe("SettingsService.load", { concurrency: true }, () => {
  const cases: { name: string; stored: unknown; want: Settings }[] = [
    {
      name: "nothing stored on the first run: the defaults",
      stored: undefined,
      want: DEFAULT_SETTINGS,
    },
    {
      name: "what is stored, with a bad value as its default",
      stored: { tockPath: homebrew, refreshMode: "sometimes" },
      want: { ...DEFAULT_SETTINGS, tockPath: homebrew },
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const { service } = await harness(tc.stored);
      assert.deepEqual(service.get(), tc.want);
    });
  }
});

describe("SettingsService.save", { concurrency: true }, () => {
  const cases: { name: string; change: Partial<Settings>; want: Settings }[] = [
    {
      name: "a change is stored and heard, with what it replaced",
      change: { refreshMode: "poll" },
      want: { ...DEFAULT_SETTINGS, refreshMode: "poll" },
    },
    {
      name: "a bad value is stored as the nearest good one",
      change: { pollSeconds: 1 },
      want: { ...DEFAULT_SETTINGS, pollSeconds: 5 },
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const { service, repository } = await harness(undefined);
      const heard: [Settings, Settings][] = [];
      service.onChange((current, previous) => heard.push([current, previous]));
      await service.save(tc.change);
      assert.deepEqual(service.get(), tc.want);
      assert.deepEqual(
        repository.save.mock.calls.map((call) => call.arguments[0]),
        [tc.want],
      );
      assert.deepEqual(heard, [[tc.want, DEFAULT_SETTINGS]]);
    });
  }
});

describe("SettingsService.onChange", { concurrency: true }, () => {
  test("a listener that unsubscribed hears nothing", async () => {
    const { service } = await harness(undefined);
    const heard: Settings[] = [];
    service.onChange((current) => heard.push(current))();
    await service.save({ refreshMode: "poll" });
    assert.deepEqual(heard, []);
  });
});

describe("SettingsService.detectTock", { concurrency: true }, () => {
  const cases: { name: string; found: string | null; saved: string[] }[] = [
    { name: "tock found: its path is kept", found: homebrew, saved: [homebrew] },
    { name: "tock not found: nothing changes", found: null, saved: [] },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const { service, repository, locator } = await harness(undefined);
      locator.locate.mock.mockImplementation(() => Promise.resolve(tc.found));
      assert.equal(await service.detectTock(), tc.found);
      assert.deepEqual(
        repository.save.mock.calls.map((call) => call.arguments[0].tockPath),
        tc.saved,
      );
      assert.equal(service.get().tockPath, tc.found ?? "");
    });
  }
});
