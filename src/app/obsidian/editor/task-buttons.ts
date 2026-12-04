import {
  RangeSetBuilder,
  StateEffect,
  type EditorState,
  type Extension,
  type Line,
} from "@codemirror/state";
import {
  Decoration,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type EditorView,
  type PluginValue,
  type ViewUpdate,
} from "@codemirror/view";
import { editorInfoField, editorLivePreviewField, setIcon, setTooltip } from "obsidian";
import { hasOwnBlockId, type TaskControls, type TaskLineView } from "../../../core/models/tasks.ts";
import type { ActivityResolver, TaskResolver, TickResolver } from "../../../core/ports/ports.ts";
import { liveDuration, tickLive } from "../render/live.ts";
import type { TaskActions } from "./task-actions.ts";
import { editorViewTarget } from "./task-targets.ts";

export interface TaskButtonsDeps {
  readonly tasks: TaskResolver;
  readonly actions: TaskActions;
  readonly activities: ActivityResolver;
  readonly time: TickResolver;
}

const redraw = StateEffect.define();

/** ▶ on open tasks, ■ on the running one, and the time tracked on each task with a block id. */
export function taskButtons(deps: TaskButtonsDeps): Extension {
  return ViewPlugin.define((view) => new TaskButtons(view, deps), {
    decorations: (plugin) => plugin.decorations,
  });
}

class TaskButtons implements PluginValue {
  decorations: DecorationSet;

  readonly #view: EditorView;
  readonly #deps: TaskButtonsDeps;
  readonly #cleanup: (() => void)[] = [];
  #detachTimes: (() => void) | null = null;
  #pending = false;
  #destroyed = false;

  constructor(view: EditorView, deps: TaskButtonsDeps) {
    this.#view = view;
    this.#deps = deps;
    this.decorations = this.#build();
    this.#syncTimes(view.state.doc.iterLines());
    this.#cleanup.push(
      deps.tasks.times.subscribe(() => {
        this.#requestRedraw();
      }),
      deps.activities.state.subscribe(() => {
        this.#requestRedraw();
      }),
      deps.time.subscribe((now) => {
        tickLive(view.contentDOM, now, ".tock-task [data-tock-since]");
      }),
      () => {
        this.#detachTimes?.();
      },
    );
  }

  update(update: ViewUpdate): void {
    if (update.docChanged && this.#detachTimes === null) {
      const { doc } = update.state;
      update.changes.iterChangedRanges((_fromA, _toA, from, to) => {
        this.#syncTimes(doc.iterLines(doc.lineAt(from).number, doc.lineAt(to).number + 1));
      });
    }
    const livePreview = update.state.field(editorLivePreviewField, false) ?? false;
    const modeChanged =
      (update.startState.field(editorLivePreviewField, false) ?? false) !== livePreview;
    // Only Live Preview hides block ids, and only off the cursor's lines.
    const cursorMoved =
      livePreview &&
      update.selectionSet &&
      cursorLines(update.startState).join() !== cursorLines(update.state).join();
    const asked = update.transactions.some((transaction) =>
      transaction.effects.some((effect) => effect.is(redraw)),
    );
    if (update.docChanged || update.viewportChanged || cursorMoved || modeChanged || asked) {
      this.decorations = this.#build();
    }
  }

  destroy(): void {
    this.#destroyed = true;
    for (const cleanup of this.#cleanup) {
      cleanup();
    }
  }

  #syncTimes(lines: Iterable<string>): void {
    // Task times read the whole log: a note asks for them once it has a task that can have time,
    // and keeps them until it closes.
    if (this.#detachTimes === null && this.#deps.tasks.needsTimes(lines)) {
      this.#detachTimes = this.#deps.tasks.attachTimes();
    }
  }

  #requestRedraw(): void {
    // Store listeners can fire inside an editor update, so the redraw waits for it to end.
    if (this.#pending) {
      return;
    }
    this.#pending = true;
    queueMicrotask(() => {
      this.#pending = false;
      if (!this.#destroyed) {
        this.#view.dispatch({ effects: redraw.of(null) });
      }
    });
  }

  #build(): DecorationSet {
    const { state } = this.#view;
    const builder = new RangeSetBuilder<Decoration>();
    const hideIds = state.field(editorLivePreviewField, false) ?? false;
    const cursor = new Set(cursorLines(state));
    let lastLine = 0;
    for (const { from, to } of this.#view.visibleRanges) {
      for (let pos = from; pos <= to;) {
        const line = state.doc.lineAt(pos);
        pos = line.to + 1;
        if (line.number <= lastLine) {
          continue;
        }
        lastLine = line.number;
        const task = this.#deps.tasks.inspect(line.text);
        if (task !== null) {
          this.#decorate(builder, line, task, hideIds && !cursor.has(line.number));
        }
      }
    }
    return builder.finish();
  }

  #decorate(
    builder: RangeSetBuilder<Decoration>,
    line: Line,
    { task, controls }: TaskLineView,
    hideId: boolean,
  ): void {
    if (controls.button === null && controls.finishedMs === 0) {
      return;
    }
    const widget = new ControlsWidget(controls, this.#deps);
    const textEnd = line.from + task.textEnd;
    if (hideId && hasOwnBlockId(task)) {
      builder.add(textEnd, line.to, Decoration.replace({ widget }));
    } else {
      builder.add(textEnd, textEnd, Decoration.widget({ widget, side: 1 }));
    }
  }
}

function cursorLines(state: EditorState): number[] {
  return state.selection.ranges.map((range) => state.doc.lineAt(range.head).number);
}

class ControlsWidget extends WidgetType {
  readonly #controls: TaskControls;
  readonly #deps: TaskButtonsDeps;

  constructor(controls: TaskControls, deps: TaskButtonsDeps) {
    super();
    this.#controls = controls;
    this.#deps = deps;
  }

  override eq(other: WidgetType): boolean {
    if (!(other instanceof ControlsWidget)) {
      return false;
    }
    const a = this.#controls;
    const b = other.#controls;
    return (
      a.button === b.button &&
      a.finishedMs === b.finishedMs &&
      a.since?.getTime() === b.since?.getTime()
    );
  }

  override toDOM(view: EditorView): HTMLElement {
    const el = createSpan({ cls: "tock-task" });
    const { button, finishedMs, since } = this.#controls;
    if (button !== null) {
      this.#renderButton(el, view, button);
    }
    if (since !== null || finishedMs > 0) {
      const chip = el.createSpan({
        cls: since === null ? "tock-task-time" : "tock-task-time is-running",
      });
      liveDuration(
        chip,
        { baseMs: finishedMs, since, format: "short", cls: "tock-task-duration" },
        this.#deps.time.now(),
      );
    }
    return el;
  }

  override ignoreEvent(): boolean {
    // The editor leaves clicks inside the widget to it.
    return true;
  }

  #renderButton(parent: HTMLElement, view: EditorView, button: "start" | "stop"): void {
    const el = parent.createEl("button", { cls: "tock-task-button clickable-icon" });
    setIcon(el, button === "start" ? "play" : "square");
    setTooltip(el, button === "start" ? "Track this task" : "Stop tracking");
    el.addEventListener("mousedown", (event) => {
      event.preventDefault();
    });
    el.addEventListener("click", (event) => {
      event.preventDefault();
      const file = view.state.field(editorInfoField, false)?.file ?? null;
      if (file === null) {
        return;
      }
      const lineNumber = view.state.doc.lineAt(view.posAtDOM(parent)).number;
      void this.#deps.actions.toggle(editorViewTarget(view, file, lineNumber));
    });
  }
}
