import { MarkdownRenderChild, type Plugin } from "obsidian";
import type { Activity } from "../../core/models/activity.ts";
import {
  parseBlockQuery,
  type RemindQuery,
  type ReportQuery,
} from "../../core/models/block-query.ts";
import { isSameDay } from "../../core/models/calendar.ts";
import type { ReminderPeriod } from "../../core/models/reminder.ts";
import { groupByDay, projectTotals } from "../../core/models/report.ts";
import { daySpans } from "../../core/models/timeline.ts";
import type { BlockReport } from "../../core/models/tracking.ts";
import type { UiContext } from "./context.ts";
import { describeBlockError, describeError } from "./messages.ts";
import {
  liveTotal,
  renderActivityRows,
  renderProblem,
  renderQuery,
  renderRunningCard,
  renderTimeline,
  renderTotalsLegend,
  renderTotalsTable,
} from "./render/blocks.ts";
import { formatDayLabel, formatRangeLabel } from "./render/format.ts";
import { tickLive } from "./render/live.ts";
import { renderReminderSections } from "./render/reminders.ts";

const REMIND_TITLES: Record<ReminderPeriod, string> = {
  default: "Reminders: overdue and the next 7 days",
  today: "Reminders today",
  week: "Reminders this week",
  overdue: "Overdue reminders",
};

/** Lists longer than this are cut, so an all-time report doesn't flood the note. */
const MAX_ROWS = 100;

const FAILED = "tock exited with an error";

export function registerCodeBlocks(plugin: Plugin, ctx: UiContext): void {
  plugin.registerMarkdownCodeBlockProcessor("tock", (source, el, info) => {
    info.addChild(new TockBlock(el, source, info.sourcePath, ctx));
  });
}

/** A ```tock block: runs its read-only command and re-renders when tock's data changes. */
class TockBlock extends MarkdownRenderChild {
  readonly #source: string;
  readonly #sourcePath: string;
  readonly #ctx: UiContext;

  constructor(el: HTMLElement, source: string, sourcePath: string, ctx: UiContext) {
    super(el);
    this.#source = source;
    this.#sourcePath = sourcePath;
    this.#ctx = ctx;
  }

  override onload(): void {
    this.containerEl.addClass("tock-block");
    const parsed = parseBlockQuery(this.#source);
    if (parsed.isErr()) {
      renderProblem(this.containerEl, "This block can't run", describeBlockError(parsed.error));
      return;
    }
    this.containerEl.createDiv({ cls: "tock-empty", text: "Loading…" });
    switch (parsed.value.kind) {
      case "report":
        this.#showReport(parsed.value);
        break;
      case "current":
        this.#showCurrent();
        break;
      case "remind":
        this.#showReminders(parsed.value);
        break;
    }
    this.register(
      this.#ctx.time.subscribe((now) => {
        tickLive(this.containerEl, now);
      }),
    );
  }

  #showReport(query: ReportQuery): void {
    const { reports, queries, time } = this.#ctx;
    this.register(
      queries.watch(
        () => reports.forBlock(query, this.#sourcePath),
        (state) => {
          renderQuery(this.containerEl, state, FAILED, (result) => {
            renderReport(this.containerEl, query, result, time.now());
          });
        },
      ),
    );
  }

  #showReminders(query: RemindQuery): void {
    const { reminders, reminderActions, queries, time } = this.#ctx;
    this.register(
      queries.watch(
        () => reminders.list(query.period),
        (state) => {
          const el = this.containerEl;
          renderQuery(el, state, FAILED, (occurrences) => {
            el.createDiv({ cls: "tock-block-title", text: REMIND_TITLES[query.period] });
            renderReminderSections(el, occurrences, time.now(), reminderActions);
          });
        },
      ),
    );
  }

  #showCurrent(): void {
    const { activities, actions, time } = this.#ctx;
    this.register(
      activities.state.subscribe(({ connection, running }) => {
        const el = this.containerEl;
        el.empty();
        if (connection.status === "failed") {
          renderProblem(el, "tock is unavailable", describeError(connection.error));
          return;
        }
        const buttons =
          running === null
            ? [
                {
                  text: "Continue last",
                  icon: "rotate-ccw",
                  run: () => void actions.continueLast(),
                },
              ]
            : [];
        renderRunningCard(el, running, time.now(), buttons);
      }),
    );
  }
}

function renderReport(el: HTMLElement, query: ReportQuery, result: BlockReport, now: Date): void {
  const { range } = result;
  const day =
    range.from !== null && range.to !== null && isSameDay(range.from, range.to) ? range.from : null;
  // A day counts only what falls on it, as its timeline shows: not the evening before a midnight.
  const spans = day === null ? null : daySpans(result.activities, day, now);
  const activities = spans?.map((span) => span.activity) ?? result.activities;
  const header = el.createDiv({ cls: "tock-block-header" });
  const title =
    query.project === ""
      ? formatRangeLabel(range)
      : `${formatRangeLabel(range)} · ${query.project}`;
  header.createSpan({ cls: "tock-block-title", text: title });
  liveTotal(header, activities, now, "tock-block-total");

  if (activities.length === 0) {
    el.createDiv({ cls: "tock-empty", text: "Nothing tracked in this period." });
    return;
  }
  if (query.summary) {
    renderTotalsTable(el, projectTotals(activities, now));
    return;
  }
  if (spans !== null) {
    renderTimeline(el, spans);
    renderTotalsLegend(el, projectTotals(activities, now));
    renderActivityRows(el, activities, { now });
    return;
  }
  renderDays(el, activities, now);
}

function renderDays(el: HTMLElement, activities: readonly Activity[], now: Date): void {
  let shown = 0;
  for (const group of groupByDay(activities)) {
    if (shown >= MAX_ROWS) {
      break;
    }
    const rows = group.activities.slice(0, MAX_ROWS - shown);
    shown += rows.length;
    const header = el.createDiv({ cls: "tock-day-header" });
    header.createSpan({ text: formatDayLabel(group.day) });
    liveTotal(header, group.activities, now, "tock-day-total");
    renderActivityRows(el, rows, { now });
  }
  if (activities.length > shown) {
    el.createDiv({
      cls: "tock-more",
      text: `${String(activities.length - shown)} more not shown. Narrow the period to see them.`,
    });
  }
}
