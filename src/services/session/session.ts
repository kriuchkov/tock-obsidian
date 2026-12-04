import type { Settings } from "../../core/models/settings.ts";
import type { Connection } from "../../core/models/tracking.ts";
import type {
  ActivityResolver,
  Disposable,
  SessionResolver,
  SettingsResolver,
  TimeProvider,
} from "../../core/ports/ports.ts";
import { type AutoRefresh, refreshPlan } from "./auto-refresh.ts";

/** Typing a path saves on every key, so the reconnect waits for it to settle. */
export const RECONNECT_DELAY_MS = 600;

export interface SessionDeps {
  readonly settings: SettingsResolver;
  readonly tracker: Pick<ActivityResolver, "state" | "connect">;
  readonly autoRefresh: Pick<AutoRefresh, "setPlan">;
  readonly time: TimeProvider;
}

export class Session implements SessionResolver, Disposable {
  readonly #settings: SettingsResolver;
  readonly #tracker: SessionDeps["tracker"];
  readonly #autoRefresh: Pick<AutoRefresh, "setPlan">;
  readonly #time: TimeProvider;
  readonly #unsubscribe: () => void;
  #pendingReconnect: Disposable | null = null;

  constructor(deps: SessionDeps) {
    this.#settings = deps.settings;
    this.#tracker = deps.tracker;
    this.#autoRefresh = deps.autoRefresh;
    this.#time = deps.time;
    this.#unsubscribe = deps.settings.onChange((current, previous) => {
      this.#apply(current, previous);
    });
  }

  async start(): Promise<Connection> {
    // On the first run the path is empty, so tock is looked for before connecting.
    if (this.#settings.get().tockPath === "") {
      await this.#settings.detectTock();
      // The connect below uses the path just found; the one its save scheduled would repeat it.
      this.#cancelReconnect();
    }
    return this.reconnect();
  }

  async reconnect(): Promise<Connection> {
    await this.#tracker.connect();
    return this.#tracker.state.get().connection;
  }

  dispose(): void {
    this.#unsubscribe();
    this.#cancelReconnect();
  }

  #apply(current: Settings, previous: Settings): void {
    if (current.tockPath !== previous.tockPath) {
      this.#cancelReconnect();
      this.#pendingReconnect = this.#time.after(RECONNECT_DELAY_MS, () => {
        this.#pendingReconnect = null;
        void this.#tracker.connect();
      });
    }
    if (
      current.refreshMode !== previous.refreshMode ||
      current.pollSeconds !== previous.pollSeconds
    ) {
      this.#autoRefresh.setPlan(refreshPlan(current));
    }
  }

  #cancelReconnect(): void {
    this.#pendingReconnect?.dispose();
    this.#pendingReconnect = null;
  }
}
