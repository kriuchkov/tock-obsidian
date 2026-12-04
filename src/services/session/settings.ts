import { DEFAULT_SETTINGS, normalizeSettings, type Settings } from "../../core/models/settings.ts";
import type {
  BinaryGateway,
  SettingsRepository,
  SettingsResolver,
} from "../../core/ports/ports.ts";

type Listener = (current: Settings, previous: Settings) => void;

export class SettingsService implements SettingsResolver {
  readonly #repository: SettingsRepository;
  readonly #locator: BinaryGateway;
  readonly #listeners = new Set<Listener>();
  #settings: Settings = DEFAULT_SETTINGS;

  constructor(repository: SettingsRepository, locator: BinaryGateway) {
    this.#repository = repository;
    this.#locator = locator;
  }

  async load(): Promise<void> {
    this.#settings = normalizeSettings(await this.#repository.load());
  }

  get(): Settings {
    return this.#settings;
  }

  onChange(listener: Listener): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  async save(change: Partial<Settings>): Promise<void> {
    const previous = this.#settings;
    this.#settings = normalizeSettings({ ...previous, ...change });
    await this.#repository.save(this.#settings);
    for (const listener of this.#listeners) {
      listener(this.#settings, previous);
    }
  }

  async detectTock(): Promise<string | null> {
    const found = await this.#locator.locate();
    if (found !== null) {
      await this.save({ tockPath: found });
    }
    return found;
  }
}
