import { taskTimes } from "../../core/models/tasks.ts";
import type { ActivityResolver, QueryResolver, TimeProvider } from "../../core/ports/ports.ts";
import { Store } from "../shared/store.ts";

const WHOLE_LOG = { from: null, to: null, project: "", description: "" };

/**
 * Keeps task times current: reads the whole log once per data change, but only while an editor
 * with tasks that can have time is open.
 */
export class TaskTimes {
  readonly state = new Store<ReadonlyMap<string, number>>(new Map());

  readonly #tracker: Pick<ActivityResolver, "report">;
  readonly #queries: QueryResolver;
  readonly #time: TimeProvider;
  #users = 0;
  #stop: (() => void) | null = null;

  constructor(
    tracker: Pick<ActivityResolver, "report">,
    queries: QueryResolver,
    time: TimeProvider,
  ) {
    this.#tracker = tracker;
    this.#queries = queries;
    this.#time = time;
  }

  attach(): () => void {
    this.#users += 1;
    if (this.#users === 1) {
      this.#stop = this.#queries.watch(
        () => this.#tracker.report(WHOLE_LOG),
        (query) => {
          // Task chips are extras: when tock fails, the status bar and views already say so.
          if (query.status === "ready") {
            this.state.set(taskTimes(query.value, this.#time.now()));
          }
        },
      );
    }
    let attached = true;
    return () => {
      if (!attached) {
        return;
      }
      attached = false;
      this.#users -= 1;
      if (this.#users === 0) {
        this.#stop?.();
        this.#stop = null;
      }
    };
  }
}
