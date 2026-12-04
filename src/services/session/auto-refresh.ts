import type { RefreshMode, Settings } from "../../core/models/settings.ts";
import { type TockInfo, watchTargets } from "../../core/models/tock-info.ts";
import type { TrackerState } from "../../core/models/tracking.ts";
import type {
  ActivityResolver,
  Disposable,
  FileWatchGateway,
  TimeProvider,
} from "../../core/ports/ports.ts";

/** How changes made outside Obsidian are picked up, as the settings say. */
export interface RefreshPlan {
  readonly mode: RefreshMode;
  readonly pollSeconds: number;
}

export function refreshPlan(settings: Settings): RefreshPlan {
  return { mode: settings.refreshMode, pollSeconds: settings.pollSeconds };
}

export type Refreshable = Pick<ActivityResolver, "state" | "refresh" | "notifyExternalChange">;

export interface AutoRefreshDeps {
  readonly target: Refreshable;
  readonly watcher: FileWatchGateway;
  readonly time: TimeProvider;
}

/** In watch mode, a slow poll still runs in case a file event is missed. */
export const SAFETY_POLL_MS = 5 * 60_000;

/**
 * Keeps the tracker in step with changes made outside Obsidian (the CLI, the tray, the MCP
 * server): file events once tock has reported its paths, a poll when it hasn't or can't.
 */
export class AutoRefresh implements Disposable {
  readonly #target: Refreshable;
  readonly #watcher: FileWatchGateway;
  readonly #time: TimeProvider;
  #unsubscribe: (() => void) | null = null;
  #plan: RefreshPlan;
  #info: TockInfo | null | undefined = undefined;
  #active: Disposable[] = [];

  constructor(deps: AutoRefreshDeps, plan: RefreshPlan) {
    this.#target = deps.target;
    this.#watcher = deps.watcher;
    this.#time = deps.time;
    this.#plan = plan;
  }

  start(): void {
    this.#unsubscribe = this.#target.state.subscribe((state) => {
      this.#onState(state);
    });
  }

  setPlan(plan: RefreshPlan): void {
    this.#plan = plan;
    this.#apply();
  }

  dispose(): void {
    this.#stop();
    this.#unsubscribe?.();
  }

  #onState(state: TrackerState): void {
    const info = state.connection.status === "connected" ? state.connection.info : null;
    // #info starts undefined, so the first state always applies.
    if (info !== this.#info) {
      this.#info = info;
      this.#apply();
    }
  }

  #apply(): void {
    this.#stop();
    const refresh = (): void => {
      void this.#target.refresh();
    };
    const targets = this.#info ? watchTargets(this.#info) : [];
    if (this.#plan.mode === "watch" && targets.length > 0) {
      this.#active.push(
        this.#watcher.watch(targets, () => {
          this.#target.notifyExternalChange();
        }),
        this.#time.every(SAFETY_POLL_MS, refresh),
      );
      return;
    }
    this.#active.push(this.#time.every(this.#plan.pollSeconds * 1000, refresh));
  }

  #stop(): void {
    for (const active of this.#active.splice(0)) {
      active.dispose();
    }
  }
}
