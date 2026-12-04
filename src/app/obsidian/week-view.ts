import {
  Component,
  ItemView,
  MarkdownRenderer,
  setTooltip,
  type App,
  type ViewStateResult,
  type WorkspaceLeaf,
} from "obsidian";
import { hasKey, isRunning, type Activity } from "../../core/models/activity.ts";
import { daysOf, formatDay, isSameDay, startOfDay } from "../../core/models/calendar.ts";
import { daySpans, hourWindow, type HourWindow, type Span } from "../../core/models/timeline.ts";
import type { QueryState } from "../../core/models/tracking.ts";
import {
  calendarRange,
  placeSpans,
  shiftAnchor,
  type CalendarMode,
} from "../../core/models/week.ts";
import type { UiContext } from "./context.ts";
import {
  iconButton,
  liveTotal,
  projectColorClass,
  projectDot,
  renderButtons,
  renderQuery,
  type CardButton,
} from "./render/blocks.ts";
import {
  activityLabel,
  formatDayLabel,
  formatRangeLabel,
  formatTags,
  formatTime,
  formatTimes,
  percent,
} from "./render/format.ts";
import { tickLive } from "./render/live.ts";

export const WEEK_VIEW = "tock-week";

/** Running blocks grow and the now line moves once a minute. */
const REDRAW_MS = 60_000;

/** What the calendar keeps when Obsidian saves and restores the view. */
interface WeekViewState {
  readonly mode: CalendarMode;
}

/** A calendar of tracked time: a week of days side by side, or one day, on an hour grid. */
export class TockWeekView extends ItemView {
  readonly #ctx: UiContext;
  #mode: CalendarMode = "week";
  #anchor: Date;
  #selectedStart: number | null = null;
  #state: QueryState<readonly Activity[]> = { status: "loading" };
  #stopQuery: (() => void) | null = null;
  #headerEl: HTMLElement | null = null;
  #gridEl: HTMLElement | null = null;
  #detailsEl: HTMLElement | null = null;
  #notesOwner: Component | null = null;
  #showsToday = false;

  constructor(leaf: WorkspaceLeaf, ctx: UiContext) {
    super(leaf);
    this.#ctx = ctx;
    this.#anchor = ctx.time.now();
  }

  override getViewType(): string {
    return WEEK_VIEW;
  }

  override getDisplayText(): string {
    return "Tock calendar";
  }

  override getIcon(): string {
    return "calendar-clock";
  }

  override getState(): Record<string, unknown> {
    return { ...super.getState(), mode: this.#mode };
  }

  override async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const mode = (state as Partial<WeekViewState> | null)?.mode;
    if ((mode === "day" || mode === "week") && mode !== this.#mode) {
      this.#mode = mode;
      this.#query();
    }
    await super.setState(state, result);
  }

  override onOpen(): Promise<void> {
    const root = this.contentEl;
    root.empty();
    root.addClass("tock-calendar");
    this.#headerEl = root.createDiv({ cls: "tock-calendar-header" });
    const body = root.createDiv({ cls: "tock-calendar-body" });
    this.#gridEl = body.createDiv({ cls: "tock-calendar-grid-wrap" });
    this.#detailsEl = body.createDiv({ cls: "tock-calendar-details" });
    this.#query();
    this.register(() => {
      this.#stopQuery?.();
    });
    this.register(
      this.#ctx.time.subscribe((now) => {
        tickLive(root, now);
      }),
    );
    this.registerInterval(
      window.setInterval(() => {
        this.#redrawNow();
      }, REDRAW_MS),
    );
    return Promise.resolve();
  }

  #query(): void {
    if (this.#gridEl === null) {
      return;
    }
    this.#stopQuery?.();
    const range = calendarRange(this.#mode, this.#anchor);
    this.#stopQuery = this.#ctx.queries.watch(
      () => this.#ctx.reports.between(range),
      (state) => {
        this.#state = state;
        this.#render();
      },
    );
  }

  #go(anchor: Date, mode: CalendarMode = this.#mode): void {
    const modeChanged = mode !== this.#mode;
    this.#anchor = anchor;
    this.#mode = mode;
    this.#query();
    if (modeChanged) {
      this.app.workspace.requestSaveLayout();
    }
  }

  #render(): void {
    this.#renderHeader();
    this.#renderGrid();
    this.#renderDetails();
  }

  #redrawNow(): void {
    // Only the grid, and only when it shows today.
    const now = this.#ctx.time.now();
    if (
      this.#showsToday ||
      daysOf(calendarRange(this.#mode, this.#anchor)).some((day) => isSameDay(day, now))
    ) {
      this.#renderGrid();
    }
  }

  #renderHeader(): void {
    const el = this.#headerEl;
    if (el === null) {
      return;
    }
    el.empty();
    const now = this.#ctx.time.now();
    const nav = el.createDiv({ cls: "tock-calendar-nav" });
    iconButton(
      nav,
      "chevron-left",
      this.#mode === "week" ? "Previous week" : "Previous day",
      () => {
        this.#go(shiftAnchor(this.#mode, this.#anchor, -1));
      },
    );
    nav.createEl("button", { text: "Today" }).addEventListener("click", () => {
      this.#go(this.#ctx.time.now());
    });
    iconButton(nav, "chevron-right", this.#mode === "week" ? "Next week" : "Next day", () => {
      this.#go(shiftAnchor(this.#mode, this.#anchor, 1));
    });
    el.createDiv({
      cls: "tock-calendar-title",
      text: formatRangeLabel(calendarRange(this.#mode, this.#anchor)),
    });
    if (this.#state.status === "ready") {
      liveTotal(el, this.#state.value, now, "tock-calendar-total");
    }
    const modes = el.createDiv({ cls: "tock-calendar-modes" });
    for (const mode of ["day", "week"] as const) {
      const button = modes.createEl("button", { text: mode === "day" ? "Day" : "Week" });
      button.toggleClass("is-active", mode === this.#mode);
      button.addEventListener("click", () => {
        this.#go(this.#anchor, mode);
      });
    }
  }

  #renderGrid(): void {
    const el = this.#gridEl;
    if (el !== null) {
      renderQuery(el, this.#state, "Can't read these days", (activities) => {
        this.#renderDays(el, activities);
      });
    }
  }

  #renderDays(el: HTMLElement, activities: readonly Activity[]): void {
    const now = this.#ctx.time.now();
    const days = daysOf(calendarRange(this.#mode, this.#anchor));
    this.#showsToday = days.some((day) => isSameDay(day, now));
    const spans = days.map((day) => daySpans(activities, day, now));
    const window = hourWindow(spans.flat());
    const grid = el.createDiv({ cls: "tock-calendar-grid" });
    grid.setCssProps({
      "--tock-days": String(days.length),
      "--tock-hours": String(window.to - window.from),
    });

    grid.createDiv({ cls: "tock-calendar-corner" });
    days.forEach((day, index) => {
      this.#renderDayHeader(grid, day, spans[index] ?? [], now);
    });
    renderHourLabels(grid, window);
    days.forEach((day, index) => {
      this.#renderDayColumn(grid, day, spans[index] ?? [], window, now);
    });
  }

  #renderDayHeader(grid: HTMLElement, day: Date, spans: readonly Span[], now: Date): void {
    const header = grid.createDiv({ cls: "tock-calendar-day-header" });
    header.toggleClass("is-today", isSameDay(day, now));
    const label = header.createEl("button", {
      cls: "tock-calendar-day-label",
      text: formatDayLabel(day),
    });
    if (this.#mode === "week") {
      setTooltip(label, "Show this day");
      label.addEventListener("click", () => {
        this.#go(day, "day");
      });
    }
    liveTotal(
      header,
      spans.map((span) => span.activity),
      now,
      "tock-calendar-day-total",
    );
  }

  #renderDayColumn(
    grid: HTMLElement,
    day: Date,
    spans: readonly Span[],
    window: HourWindow,
    now: Date,
  ): void {
    const column = grid.createDiv({ cls: "tock-calendar-day" });
    const minutes = (window.to - window.from) * 60;
    const offset = (minute: number): string => percent((minute - window.from * 60) / minutes);
    for (let hour = window.from; hour < window.to; hour++) {
      column
        .createDiv({ cls: "tock-calendar-hour-line" })
        .setCssProps({ "--tock-top": offset(hour * 60) });
    }
    if (isSameDay(day, now)) {
      const minute = (now.getTime() - startOfDay(now).getTime()) / 60_000;
      column.createDiv({ cls: "tock-calendar-now" }).setCssProps({ "--tock-top": offset(minute) });
    }
    for (const { span, lane, lanes } of placeSpans(spans)) {
      this.#renderBlock(column, span, lane, lanes, offset, minutes);
    }
  }

  #renderBlock(
    column: HTMLElement,
    span: Span,
    lane: number,
    lanes: number,
    offset: (minute: number) => string,
    minutes: number,
  ): void {
    const { activity, source } = span;
    const block = column.createEl("button", {
      cls: ["tock-calendar-block", projectColorClass(activity.project)],
    });
    block.toggleClass("is-running", span.running);
    block.toggleClass("is-selected", source.start.getTime() === this.#selectedStart);
    block.setCssProps({
      "--tock-top": offset(span.startMinute),
      "--tock-height": percent(Math.max(span.endMinute - span.startMinute, 1) / minutes),
      "--tock-left": percent(lane / lanes),
      "--tock-width": percent(1 / lanes),
    });
    block.createDiv({ cls: "tock-calendar-block-title", text: activity.description });
    block.createDiv({
      cls: "tock-calendar-block-meta",
      text: `${activity.project} · ${formatTimes(activity)}`,
    });
    setTooltip(block, `${activityLabel(source)}\n${formatTimes(source)}`);
    block.addEventListener("click", () => {
      // The start time is the one thing tock keeps unique per activity.
      this.#selectedStart = source.start.getTime();
      this.#renderGrid();
      this.#renderDetails();
    });
  }

  #selectedActivity(): Activity | null {
    if (this.#state.status !== "ready" || this.#selectedStart === null) {
      return null;
    }
    const selected = this.#selectedStart;
    return this.#state.value.find((activity) => activity.start.getTime() === selected) ?? null;
  }

  #renderDetails(): void {
    const el = this.#detailsEl;
    if (el === null) {
      return;
    }
    el.empty();
    if (this.#notesOwner !== null) {
      this.removeChild(this.#notesOwner);
      this.#notesOwner = null;
    }
    const activity = this.#selectedActivity();
    if (activity === null) {
      el.createDiv({ cls: "tock-empty", text: "Pick an activity to see its notes." });
      return;
    }
    const title = el.createDiv({ cls: "tock-details-title" });
    projectDot(title, activity.project);
    title.createSpan({ text: activity.description });
    el.createDiv({
      cls: "tock-details-meta",
      text: `${activity.project} · ${formatDay(activity.start)} · ${formatTimes(activity)}`,
    });
    liveTotal(el, [activity], this.#ctx.time.now(), "tock-details-duration", "clock");
    if (activity.tags.length > 0) {
      el.createDiv({ cls: "tock-details-tags", text: formatTags(activity.tags) });
    }
    if (activity.notes !== "") {
      // A component of their own, so what the notes render, such as embeds, unloads with them.
      this.#notesOwner = this.addChild(new Component());
      void MarkdownRenderer.render(
        this.app,
        activity.notes,
        el.createDiv({ cls: "tock-details-notes" }),
        "",
        this.#notesOwner,
      );
    }
    renderButtons(el, this.#detailButtons(activity));
    if (!hasKey(activity)) {
      el.createDiv({
        cls: "tock-details-hint",
        text: "A newer tock lets you add notes and tags here.",
      });
    }
  }

  #detailButtons(activity: Activity): CardButton[] {
    const { actions } = this.#ctx;
    const buttons: CardButton[] = [
      isRunning(activity)
        ? { text: "Stop", icon: "square", run: () => void actions.stop() }
        : { text: "Start again", icon: "play", run: () => void actions.continueActivity(activity) },
    ];
    if (hasKey(activity)) {
      buttons.push(
        { text: "Note", icon: "message-square-plus", run: () => void actions.addNoteTo(activity) },
        { text: "Tags", icon: "tag", run: () => void actions.addTagsTo(activity) },
      );
    }
    const dayNote = this.app.metadataCache.getFirstLinkpathDest(formatDay(activity.start), "");
    if (dayNote !== null) {
      buttons.push({
        text: "Day note",
        icon: "calendar",
        run: () => void this.app.workspace.getLeaf(false).openFile(dayNote),
      });
    }
    return buttons;
  }
}

function renderHourLabels(grid: HTMLElement, window: HourWindow): void {
  const labels = grid.createDiv({ cls: "tock-calendar-hours" });
  for (let hour = window.from; hour < window.to; hour++) {
    labels.createDiv({ cls: "tock-calendar-hour", text: formatTime(new Date(2000, 0, 1, hour)) });
  }
}

export async function revealWeekView(app: App): Promise<void> {
  const { workspace } = app;
  const leaf = workspace.getLeavesOfType(WEEK_VIEW)[0] ?? workspace.getLeaf("tab");
  await leaf.setViewState({ type: WEEK_VIEW, active: true });
  await workspace.revealLeaf(leaf);
}
