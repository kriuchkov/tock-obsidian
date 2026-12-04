import type { ResultAsync } from "neverthrow";
import type { TockError } from "../../core/errors/errors.ts";
import type { QueryState } from "../../core/models/tracking.ts";
import type { Observable, QueryResolver } from "../../core/ports/ports.ts";

export function liveQuery<T>(
  changes: Observable<number>,
  query: () => ResultAsync<T, TockError>,
  render: (state: QueryState<T>) => void,
): () => void {
  let latest = 0;
  let stopped = false;
  const current = (ticket: number): boolean => !stopped && ticket === latest;

  render({ status: "loading" });
  const unsubscribe = changes.subscribe(() => {
    const ticket = ++latest;
    void query().match(
      (value) => {
        if (current(ticket)) {
          render({ status: "ready", value });
        }
      },
      (error) => {
        if (current(ticket)) {
          render({ status: "failed", error });
        }
      },
    );
  });
  return () => {
    stopped = true;
    unsubscribe();
  };
}

export class LiveQueries implements QueryResolver {
  readonly #changes: Observable<number>;

  constructor(changes: Observable<number>) {
    this.#changes = changes;
  }

  watch<T>(
    query: () => ResultAsync<T, TockError>,
    render: (state: QueryState<T>) => void,
  ): () => void {
    return liveQuery(this.#changes, query, render);
  }
}
