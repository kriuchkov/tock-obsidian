import type { App } from "obsidian";
import type {
  ActivityResolver,
  QueryResolver,
  ReminderResolver,
  ReportResolver,
  SessionResolver,
  SettingsResolver,
  StartFormResolver,
  TaskResolver,
  TickResolver,
} from "../../core/ports/ports.ts";
import type { ReminderActions } from "./reminder-actions.ts";
import type { TrackingActions } from "./tracking-actions.ts";

/** The use cases the Obsidian UI drives. The composition root builds them. */
export interface UseCases {
  readonly activities: ActivityResolver;
  readonly reports: ReportResolver;
  readonly queries: QueryResolver;
  readonly time: TickResolver;
  readonly reminders: ReminderResolver;
  readonly tasks: TaskResolver;
  readonly startForms: StartFormResolver;
  readonly settings: SettingsResolver;
  readonly session: SessionResolver;
}

/** What views, blocks and editor buttons share: the use cases and the actions over them. */
export interface UiContext extends UseCases {
  readonly app: App;
  readonly actions: TrackingActions;
  readonly reminderActions: ReminderActions;
}
