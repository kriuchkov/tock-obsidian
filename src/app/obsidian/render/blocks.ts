import { setIcon, setTooltip } from "obsidian";
import { isRunning, type Activity } from "../../../core/models/activity.ts";
import { formatShort } from "../../../core/models/duration.ts";
import { colorSlot } from "../../../core/models/notes.ts";
import { totalMs, type ProjectTotal } from "../../../core/models/report.ts";
import { hourWindow, type Span } from "../../../core/models/timeline.ts";
import type { QueryState } from "../../../core/models/tracking.ts";
import { activityLabel, formatTags, formatTime, formatTimes, percent } from "./format.ts";
import { describeError } from "../messages.ts";
import { liveDuration, type DurationFormat } from "./live.ts";

/** Seven theme colors (yellow is left for "running"), picked per project by name. */
const PROJECT_COLORS = 7;

export function projectColorClass(project: string): string {
  return `tock-color-${String(colorSlot(project, PROJECT_COLORS))}`;
}

export function projectDot(parent: HTMLElement, project: string): HTMLElement {
  return parent.createSpan({ cls: ["tock-dot", projectColorClass(project)] });
}

export function liveTotal(
  parent: HTMLElement,
  activities: readonly Activity[],
  now: Date,
  cls: string,
  format: DurationFormat = "short",
): HTMLElement {
  const running = activities.find(isRunning) ?? null;
  const finished = activities.filter((activity) => activity !== running);
  const since = running?.start ?? null;
  return liveDuration(parent, { baseMs: totalMs(finished, now), since, format, cls }, now);
}

/** While the query loads, `el` keeps what it shows. */
export function renderQuery<T>(
  el: HTMLElement,
  state: QueryState<T>,
  problemTitle: string,
  ready: (value: T) => void,
): void {
  if (state.status === "loading") {
    return;
  }
  el.empty();
  if (state.status === "failed") {
    renderProblem(el, problemTitle, describeError(state.error));
    return;
  }
  ready(state.value);
}

export function iconButton(
  parent: HTMLElement,
  icon: string,
  label: string,
  run: () => void,
  cls: readonly string[] = [],
): HTMLElement {
  const button = parent.createEl("button", {
    cls: ["clickable-icon", ...cls],
    attr: { "aria-label": label },
  });
  setIcon(button, icon);
  button.addEventListener("click", run);
  return button;
}

export function renderTimeline(parent: HTMLElement, spans: readonly Span[]): void {
  const window = hourWindow(spans);
  const minutes = (window.to - window.from) * 60;
  const timeline = parent.createDiv({ cls: "tock-timeline" });
  const track = timeline.createDiv({ cls: "tock-timeline-track" });
  for (const span of spans) {
    const segment = track.createDiv({
      cls: ["tock-timeline-span", projectColorClass(span.activity.project)],
    });
    segment.toggleClass("is-running", span.running);
    segment.setCssProps({
      "--tock-offset": percent((span.startMinute - window.from * 60) / minutes),
      "--tock-size": percent(Math.max(span.endMinute - span.startMinute, 1) / minutes),
    });
    setTooltip(segment, `${activityLabel(span.activity)}\n${formatTimes(span.activity)}`);
  }
  const axis = timeline.createDiv({ cls: "tock-timeline-axis" });
  const hours = window.to - window.from;
  const step = hours > 12 ? 3 : 2;
  for (let hour = window.from; hour <= window.to; hour += step) {
    const label = axis.createSpan({
      text: formatTime(new Date(2000, 0, 1, hour)).replace(/:00/, ""),
    });
    label.setCssProps({ "--tock-offset": percent((hour - window.from) / hours) });
  }
}

export interface RowOptions {
  readonly now: Date;
  readonly onContinue?: (activity: Activity) => void;
}

export function renderActivityRows(
  parent: HTMLElement,
  activities: readonly Activity[],
  options: RowOptions,
): void {
  const list = parent.createDiv({ cls: "tock-rows" });
  for (const activity of activities) {
    const running = isRunning(activity);
    const row = list.createDiv({ cls: "tock-row" });
    row.toggleClass("is-running", running);
    projectDot(row, activity.project);
    const main = row.createDiv({ cls: "tock-row-main" });
    main.createDiv({ cls: "tock-row-title", text: activity.description });
    const meta = [activity.project, formatTimes(activity), formatTags(activity.tags)].filter(
      (part) => part !== "",
    );
    main.createDiv({ cls: "tock-row-meta", text: meta.join(" · ") });
    liveTotal(row, [activity], options.now, "tock-row-duration");
    const onContinue = options.onContinue;
    if (onContinue !== undefined && !running) {
      iconButton(
        row,
        "play",
        "Start again",
        () => {
          onContinue(activity);
        },
        ["tock-row-action"],
      );
    }
  }
}

export function renderTotalsTable(parent: HTMLElement, totals: readonly ProjectTotal[]): void {
  const table = parent.createEl("table", { cls: "tock-totals" });
  const head = table.createTHead().insertRow();
  for (const title of ["Project", "Share", "Time"]) {
    head.createEl("th", { text: title });
  }
  const body = table.createTBody();
  for (const total of totals) {
    const row = body.insertRow();
    const project = row.insertCell();
    projectDot(project, total.project);
    project.appendText(total.project);
    row.insertCell().setText(`${String(Math.round(total.share * 100))}%`);
    row.insertCell().setText(formatShort(total.ms));
  }
}

export function renderTotalsLegend(parent: HTMLElement, totals: readonly ProjectTotal[]): void {
  const legend = parent.createDiv({ cls: "tock-legend" });
  for (const total of totals) {
    const chip = legend.createSpan({ cls: "tock-legend-item" });
    projectDot(chip, total.project);
    chip.createSpan({ text: total.project });
    chip.createSpan({ cls: "tock-legend-time", text: formatShort(total.ms) });
  }
}

/** A button on the running card: an icon with text, highlighted when it is the main action. */
export interface CardButton {
  readonly text: string;
  readonly icon: string;
  readonly cta?: boolean;
  readonly run: () => void;
}

export function renderRunningCard(
  parent: HTMLElement,
  running: Activity | null,
  now: Date,
  buttons: readonly CardButton[],
): HTMLElement {
  const card = parent.createDiv({ cls: "tock-card tock-running-card" });
  card.toggleClass("is-running", running !== null);
  if (running === null) {
    card.createDiv({ cls: "tock-card-title is-idle", text: "Nothing running" });
  } else {
    const head = card.createDiv({ cls: "tock-card-eyebrow" });
    head.createSpan({ cls: "tock-live-dot" });
    head.createSpan({ text: `Running since ${formatTime(running.start)}` });
    card.createDiv({ cls: "tock-card-title", text: running.description });
    const meta = card.createDiv({ cls: "tock-card-meta" });
    projectDot(meta, running.project);
    meta.createSpan({
      text: [running.project, formatTags(running.tags)].filter((part) => part !== "").join(" · "),
    });
    liveTotal(card, [running], now, "tock-card-timer", "clock");
  }
  if (buttons.length > 0) {
    renderButtons(card, buttons);
  }
  return card;
}

export function renderButtons(parent: HTMLElement, buttons: readonly CardButton[]): void {
  const row = parent.createDiv({ cls: "tock-card-buttons" });
  for (const button of buttons) {
    const el = row.createEl("button", { cls: button.cta === true ? "mod-cta" : "" });
    setIcon(el.createSpan({ cls: "tock-button-icon" }), button.icon);
    el.createSpan({ text: button.text });
    el.addEventListener("click", button.run);
  }
}

export function renderProblem(parent: HTMLElement, title: string, detail: string): void {
  const problem = parent.createDiv({ cls: "tock-problem" });
  problem.createDiv({ cls: "tock-problem-title", text: title });
  problem.createDiv({ cls: "tock-problem-detail", text: detail });
}
