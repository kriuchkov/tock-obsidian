import type {
  ActivityResolver,
  Disposable,
  TickResolver,
  TimeProvider,
} from "../../core/ports/ports.ts";

const TICK_MS = 1000;

export interface TickerOptions {
  readonly tracker: Pick<ActivityResolver, "state">;
  readonly time: TimeProvider;
}

export class Ticker implements TickResolver {
  readonly #tracker: Pick<ActivityResolver, "state">;
  readonly #time: TimeProvider;
  readonly #listeners = new Set<(now: Date) => void>();
  #unwatch: (() => void) | null = null;
  #timer: Disposable | null = null;

  constructor(options: TickerOptions) {
    this.#tracker = options.tracker;
    this.#time = options.time;
  }

  start(): void {
    this.#unwatch = this.#tracker.state.subscribe(({ running }) => {
      this.#toggle(running !== null);
    });
  }

  now(): Date {
    return this.#time.now();
  }

  subscribe(listener: (now: Date) => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  dispose(): void {
    this.#unwatch?.();
    this.#toggle(false);
  }

  #toggle(on: boolean): void {
    if (on && this.#timer === null) {
      this.#timer = this.#time.every(TICK_MS, () => {
        const now = this.#time.now();
        for (const listener of this.#listeners) {
          listener(now);
        }
      });
    } else if (!on && this.#timer !== null) {
      this.#timer.dispose();
      this.#timer = null;
    }
  }
}
