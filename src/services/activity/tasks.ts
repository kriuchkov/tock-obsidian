import { okAsync, type ResultAsync } from "neverthrow";
import type { TockError } from "../../core/errors/errors.ts";
import { validateStartDraft } from "../../core/models/start-request.ts";
import {
  blockIdEdit,
  blockLink,
  hasBlockTask,
  isTaskRunning,
  newBlockId,
  type NotTrackable,
  parseTaskLine,
  taskControls,
  type TaskLine,
  type TaskLineView,
  type TaskLink,
  type TaskToggle,
} from "../../core/models/tasks.ts";
import type {
  ActivityResolver,
  NotesRepository,
  Observable,
  RandomProvider,
  SettingsResolver,
  TaskLineGateway,
  TaskResolver,
} from "../../core/ports/ports.ts";
import { noteContext } from "./start-forms.ts";
import type { TaskTimes } from "./task-times.ts";

export interface TaskTrackingDeps {
  readonly tracker: Pick<ActivityResolver, "state" | "start" | "stop" | "addNote">;
  readonly times: TaskTimes;
  readonly notes: NotesRepository;
  readonly settings: Pick<SettingsResolver, "get">;
  readonly random: RandomProvider;
}

export class TaskTracking implements TaskResolver {
  readonly #tracker: TaskTrackingDeps["tracker"];
  readonly #times: TaskTimes;
  readonly #notes: NotesRepository;
  readonly #settings: Pick<SettingsResolver, "get">;
  readonly #random: RandomProvider;

  constructor(deps: TaskTrackingDeps) {
    this.#tracker = deps.tracker;
    this.#times = deps.times;
    this.#notes = deps.notes;
    this.#settings = deps.settings;
    this.#random = deps.random;
  }

  get times(): Observable<ReadonlyMap<string, number>> {
    return this.#times.state;
  }

  attachTimes(): () => void {
    return this.#times.attach();
  }

  needsTimes(lines: Iterable<string>): boolean {
    return hasBlockTask(lines);
  }

  inspect(line: string): TaskLineView | null {
    const task = parseTaskLine(line);
    if (task === null) {
      return null;
    }
    const { running } = this.#tracker.state.get();
    const controls = taskControls(task, running, this.#times.state.get());
    return { task, canLink: running !== null && controls.button !== "stop", controls };
  }

  toggle(target: TaskLineGateway): ResultAsync<TaskToggle, TockError> {
    const task = trackable(target.text);
    if ("kind" in task) {
      return okAsync(task);
    }
    if (isTaskRunning(task, this.#tracker.state.get().running)) {
      return this.#tracker.stop().map((activity): TaskToggle => ({ kind: "stopped", activity }));
    }
    const link = this.#link(target, task);
    const { project } = noteContext(
      this.#notes,
      target.notePath,
      this.#settings.get().projectProperty,
    );
    const prefill = { description: task.description, tags: task.tags.join(" ") };
    return validateStartDraft({ project: project ?? "", ...prefill, note: link, at: null }).match(
      (request) =>
        this.#tracker.start(request).map((activity): TaskToggle => ({ kind: "started", activity })),
      () =>
        okAsync<TaskToggle, TockError>({
          kind: "needs-form",
          form: { note: { project, link }, linkNote: true, prefill },
        }),
    );
  }

  linkToRunning(target: TaskLineGateway): ResultAsync<TaskLink, TockError> {
    const task = trackable(target.text);
    if ("kind" in task) {
      return okAsync(task);
    }
    if (this.#tracker.state.get().running === null) {
      return okAsync({ kind: "nothing-running" });
    }
    return this.#tracker
      .addNote(this.#link(target, task))
      .map((updated): TaskLink =>
        updated === null ? { kind: "nothing-running" } : { kind: "linked", activity: updated },
      );
  }

  #link(target: TaskLineGateway, task: TaskLine): string {
    let id = task.blockId;
    if (id === null) {
      id = newBlockId(() => this.#random.next());
      target.edit(blockIdEdit(target.text, id));
    }
    return blockLink(this.#notes.linktext(target.notePath), id);
  }
}

function trackable(line: string): TaskLine | NotTrackable {
  const task = parseTaskLine(line);
  if (task === null) {
    return { kind: "not-a-task" };
  }
  return task.description === "" ? { kind: "no-text" } : task;
}
