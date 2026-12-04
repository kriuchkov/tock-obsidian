import { ItemView, type App, type WorkspaceLeaf } from "obsidian";
import type { Activity } from "../../core/models/activity.ts";
import { comingReminders, type ReminderOccurrence } from "../../core/models/reminder.ts";
import { activitiesOn } from "../../core/models/timeline.ts";
import type { QueryState, TrackerState } from "../../core/models/tracking.ts";
import { calendarRange } from "../../core/models/week.ts";
import type { UiContext } from "./context.ts";
import { describeError } from "./messages.ts";
import {
  liveTotal,
  renderActivityRows,
  renderProblem,
  renderQuery,
  renderRunningCard,
  type CardButton,
} from "./render/blocks.ts";
import { tickLive } from "./render/live.ts";
import { renderReminderSections } from "./render/reminders.ts";
import { revealWeekView } from "./week-view.ts";

export const SIDEBAR_VIEW = "tock-sidebar";

/** The right-sidebar panel: what runs now, today's activities and the week's total. */
export class TockSidebarView extends ItemView {
  readonly #ctx: UiContext;

  constructor(leaf: WorkspaceLeaf, ctx: UiContext) {
    super(leaf);
    this.#ctx = ctx;
  }

  override getViewType(): string {
    return SIDEBAR_VIEW;
  }

  override getDisplayText(): string {
    return "Tock";
  }

  override getIcon(): string {
    return "timer";
  }

  override onOpen(): Promise<void> {
    const { activities, reports, queries, reminders, time } = this.#ctx;
    const root = this.contentEl;
    root.empty();
    root.addClass("tock-sidebar");
    const runningEl = root.createDiv();
    const remindersEl = root.createDiv();
    const daysEl = root.createDiv();

    this.register(
      activities.state.subscribe((state) => {
        this.#renderRunning(runningEl, state);
      }),
    );
    this.register(
      queries.watch(
        () => reports.between(calendarRange("week", time.now())),
        (state) => {
          this.#renderDays(daysEl, state);
        },
      ),
    );
    this.register(
      queries.watch(
        () => reminders.list("default"),
        (state) => {
          this.#renderReminders(remindersEl, state);
        },
      ),
    );
    this.register(
      time.subscribe((now) => {
        tickLive(root, now);
      }),
    );
    return Promise.resolve();
  }

  #renderReminders(el: HTMLElement, state: QueryState<ReminderOccurrence[]>): void {
    // Nothing at all when there are none, or when tock has no reminders.
    if (state.status === "failed" && state.error.kind === "unsupported") {
      el.empty();
      return;
    }
    renderQuery(el, state, "Can't read reminders", (occurrences) => {
      const now = this.#ctx.time.now();
      const coming = comingReminders(occurrences, now);
      if (coming.length > 0) {
        renderReminderSections(
          section(el, "Reminders").body,
          coming,
          now,
          this.#ctx.reminderActions,
        );
      }
    });
  }

  #renderRunning(el: HTMLElement, state: TrackerState): void {
    const { actions, time } = this.#ctx;
    el.empty();
    const { connection, running } = state;
    if (connection.status === "failed") {
      renderProblem(el, "tock is unavailable", describeError(connection.error));
      renderRunningCard(el, null, time.now(), [
        { text: "Try again", icon: "refresh-cw", run: () => void actions.refresh() },
      ]);
      return;
    }
    const buttons: CardButton[] =
      running === null
        ? [
            {
              text: "Start…",
              icon: "play",
              cta: true,
              run: () => {
                actions.openStart();
              },
            },
            { text: "Continue last", icon: "rotate-ccw", run: () => void actions.continueLast() },
          ]
        : [
            { text: "Stop", icon: "square", cta: true, run: () => void actions.stop() },
            { text: "Note", icon: "message-square-plus", run: () => void actions.addNote() },
            {
              text: "Switch",
              icon: "repeat",
              run: () => {
                actions.openStart();
              },
            },
          ];
    renderRunningCard(el, running, time.now(), buttons);
  }

  #renderDays(el: HTMLElement, state: QueryState<readonly Activity[]>): void {
    renderQuery(el, state, "Can't read this week", (week) => {
      this.#renderWeek(el, week);
    });
  }

  #renderWeek(el: HTMLElement, week: readonly Activity[]): void {
    const { actions, time } = this.#ctx;
    const now = time.now();
    const today = activitiesOn(week, now, now);
    const todaySection = section(el, "Today");
    liveTotal(todaySection.header, today, now, "tock-section-total");
    if (today.length === 0) {
      todaySection.body.createDiv({ cls: "tock-empty", text: "Nothing tracked today." });
    } else {
      renderActivityRows(todaySection.body, [...today].reverse(), {
        now,
        onContinue: (activity) => void actions.continueActivity(activity),
      });
    }
    const weekSection = section(el, "This week");
    liveTotal(weekSection.header, week, now, "tock-section-total");
    const open = weekSection.body.createEl("button", {
      cls: "tock-open-calendar",
      text: "Open the calendar",
    });
    open.addEventListener("click", () => void revealWeekView(this.app));
  }
}

function section(parent: HTMLElement, title: string): { header: HTMLElement; body: HTMLElement } {
  const el = parent.createDiv({ cls: "tock-section" });
  const header = el.createDiv({ cls: "tock-section-header" });
  header.createSpan({ cls: "tock-section-title", text: title });
  return { header, body: el.createDiv({ cls: "tock-section-body" }) };
}

export async function revealSidebar(app: App): Promise<void> {
  const { workspace } = app;
  const leaf = workspace.getLeavesOfType(SIDEBAR_VIEW)[0] ?? workspace.getRightLeaf(false);
  if (leaf === null) {
    return;
  }
  await leaf.setViewState({ type: SIDEBAR_VIEW, active: true });
  await workspace.revealLeaf(leaf);
}
