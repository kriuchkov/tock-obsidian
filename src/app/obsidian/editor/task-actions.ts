import type { TaskLineGateway, TaskResolver, TickResolver } from "../../../core/ports/ports.ts";
import { startedMessage, stoppedMessage, withNotice } from "../messages.ts";
import { activityLabel } from "../render/format.ts";
import type { TrackingActions } from "../tracking-actions.ts";

export interface TaskActionsDeps {
  readonly tasks: TaskResolver;
  readonly actions: TrackingActions;
  readonly time: TickResolver;
}

/** What task buttons, commands and menu items do. Failures become notices here. */
export class TaskActions {
  readonly #tasks: TaskResolver;
  readonly #actions: TrackingActions;
  readonly #time: TickResolver;

  constructor(deps: TaskActionsDeps) {
    this.#tasks = deps.tasks;
    this.#actions = deps.actions;
    this.#time = deps.time;
  }

  toggle(target: TaskLineGateway): Promise<void> {
    return withNotice(this.#tasks.toggle(target), (outcome) => {
      switch (outcome.kind) {
        case "not-a-task":
          return "This line isn't a task.";
        case "no-text":
          return "The task has no text to track.";
        case "stopped":
          return stoppedMessage(outcome.activity, this.#time.now());
        case "started":
          return startedMessage(outcome.activity);
        case "needs-form":
          this.#actions.openStart(outcome.form);
          return null;
      }
    });
  }

  linkToRunning(target: TaskLineGateway): Promise<void> {
    return withNotice(this.#tasks.linkToRunning(target), (outcome) => {
      switch (outcome.kind) {
        case "not-a-task":
          return "This line isn't a task.";
        case "no-text":
          return "The task has no text to track.";
        case "nothing-running":
          return "Nothing is running.";
        case "linked":
          return `Linked the task to ${activityLabel(outcome.activity)}.`;
      }
    });
  }
}
