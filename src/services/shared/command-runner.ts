import { ResultAsync } from "neverthrow";
import type { TimeProvider } from "../../core/ports/ports.ts";
import { SerialQueue } from "./serial-queue.ts";
import { Store } from "./store.ts";

const DEFAULT_QUIET_MS = 1500;

/**
 * Runs tock commands one at a time, so a refresh never reads halfway through a start, and counts
 * data changes so views know when to read again. File events in the `quietMs` after a command are
 * its own, and ignored.
 */
export class CommandRunner {
  readonly revision = new Store(0);

  readonly #queue = new SerialQueue();
  readonly #time: TimeProvider;
  readonly #quietMs: number;
  #quietUntil = 0;

  constructor(time: TimeProvider, quietMs = DEFAULT_QUIET_MS) {
    this.#time = time;
    this.#quietMs = quietMs;
  }

  read<T, E>(task: () => ResultAsync<T, E>): ResultAsync<T, E> {
    const done = this.#queue.run(async () => {
      const result = await task();
      this.#quietUntil = this.#time.now().getTime() + this.#quietMs;
      return result;
    });
    return new ResultAsync(done);
  }

  write<T, E>(task: () => ResultAsync<T, E>): ResultAsync<T, E> {
    return this.read(task).andTee(() => {
      this.changed();
    });
  }

  changed(): void {
    this.revision.update((revision) => revision + 1);
  }

  isQuiet(): boolean {
    return this.#time.now().getTime() < this.#quietUntil;
  }
}
