import type { TrackerState } from "../../core/models/tracking.ts";
import type { TickResolver } from "../../core/ports/ports.ts";
import { elapsedMs } from "../../core/models/activity.ts";
import { formatClock } from "../../core/models/duration.ts";
import { describeError } from "./messages.ts";
import { activityLabel } from "./render/format.ts";

/** The running activity and its live timer in Obsidian's status bar. */
export class StatusBar {
  readonly #el: HTMLElement;
  readonly #label: HTMLElement;
  readonly #timer: HTMLElement;
  readonly #time: TickResolver;
  #state: TrackerState | null = null;

  constructor(el: HTMLElement, time: TickResolver, onClick: (event: MouseEvent) => void) {
    this.#el = el;
    this.#time = time;
    el.addClass("tock-status", "mod-clickable");
    el.createSpan({ cls: "tock-status-dot" });
    this.#label = el.createSpan({ cls: "tock-status-label" });
    this.#timer = el.createSpan({ cls: "tock-status-timer" });
    el.addEventListener("click", onClick);
  }

  render(state: TrackerState): void {
    this.#state = state;
    const { connection, running } = state;
    this.#el.toggleClass("is-running", running !== null);
    this.#el.toggleClass("is-failed", connection.status === "failed");

    if (connection.status === "failed") {
      this.#show("tock unavailable", describeError(connection.error));
    } else if (running !== null) {
      this.#show(activityLabel(running), "Click to stop or switch");
    } else if (connection.status === "connecting") {
      this.#show("tock…", "Connecting to tock");
    } else {
      this.#show("Start tracking", "Nothing is running. Click to start.");
    }
    this.tick();
  }

  tick(): void {
    const running = this.#state?.running ?? null;
    this.#timer.setText(running === null ? "" : formatClock(elapsedMs(running, this.#time.now())));
  }

  setVisible(visible: boolean): void {
    this.#el.toggle(visible);
  }

  #show(label: string, tooltip: string): void {
    this.#label.setText(label);
    this.#el.setAttr("aria-label", tooltip);
  }
}
