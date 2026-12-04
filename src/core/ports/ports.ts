import type { ResultAsync } from "neverthrow";
import type { TockError } from "../errors/errors.ts";
import type { Activity } from "../models/activity.ts";
import type { ReportQuery } from "../models/block-query.ts";
import type { DayRange } from "../models/calendar.ts";
import type {
  OccurrenceRef,
  ReminderAlert,
  ReminderOccurrence,
  ReminderPeriod,
} from "../models/reminder.ts";
import type { NoticeMode, Settings } from "../models/settings.ts";
import type { StartRequest } from "../models/start-request.ts";
import type { LineEdit, TaskLineView, TaskLink, TaskToggle } from "../models/tasks.ts";
import type { TockInfo, WatchTarget } from "../models/tock-info.ts";
import type {
  BlockReport,
  Connection,
  QueryState,
  RecentSnapshot,
  ReportFilter,
  StartForm,
  TrackerState,
} from "../models/tracking.ts";

// A port's suffix says who implements it: a Resolver is a service's API; a Repository, Gateway,
// Provider or Notifier is something a service needs, met by an adapter, or by the delivery layer
// for a callback into the UI. Observable and Disposable are shared contracts, not ports.
// test/architecture.test.ts checks both.

/** A value that changes over time. A new subscriber hears the current value at once. */
export interface Observable<T> {
  get(): T;
  subscribe(listener: (value: T) => void): () => void;
}

/** Something running that stops when disposed: a timer, a watch. */
export interface Disposable {
  dispose(): void;
}

/**
 * Tracking activities in tock: starting, stopping, annotating, and reading the log. Rules such as
 * "starting stops the running activity" stay in tock. A failed call gives its TockError as the
 * Result's error, except `connect` and `refresh`, which put failures in the state. A change to the
 * running activity gives null when nothing runs, rather than letting tock pick the last one. A
 * report asked for again before the data changes is shared, and the plugin's own changes aren't
 * taken for outside ones.
 */
export interface ActivityResolver {
  readonly state: Observable<TrackerState>;
  connect(): Promise<void>;
  refresh(): Promise<void>;
  notifyExternalChange(): void;
  adopt(started: Activity): void;
  start(request: StartRequest): ResultAsync<Activity, TockError>;
  startAgain(activity: Activity): ResultAsync<Activity, TockError>;
  stop(): ResultAsync<Activity | null, TockError>;
  continueLast(): ResultAsync<Activity, TockError>;
  addNote(text: string): ResultAsync<Activity | null, TockError>;
  addTags(tags: readonly string[]): ResultAsync<Activity | null, TockError>;
  noteOn(key: string, text: string): ResultAsync<Activity, TockError>;
  tagOn(key: string, tags: readonly string[]): ResultAsync<Activity, TockError>;
  report(filter: ReportFilter): ResultAsync<readonly Activity[], TockError>;
  recent(): ResultAsync<RecentSnapshot, TockError>;
}

/**
 * Activities for views and ```tock report blocks; a block in a daily note counts its period from
 * the note's date.
 */
export interface ReportResolver {
  between(range: DayRange): ResultAsync<readonly Activity[], TockError>;
  forBlock(query: ReportQuery, notePath: string): ResultAsync<BlockReport, TockError>;
}

/**
 * Markdown tasks as activities: the activity's notes link the task's block, `[[note#^tock-7m1q]]`,
 * which is how the task finds its time again; the block id is added on the first start. Task times
 * read the whole log, so they stay current only while someone is attached.
 */
export interface TaskResolver {
  readonly times: Observable<ReadonlyMap<string, number>>;
  attachTimes(): () => void;
  needsTimes(lines: Iterable<string>): boolean;
  inspect(line: string): TaskLineView | null;
  toggle(target: TaskLineGateway): ResultAsync<TaskToggle, TockError>;
  linkToRunning(target: TaskLineGateway): ResultAsync<TaskLink, TockError>;
}

/** What the start form opens with: the active note's project and link, as the settings say. */
export interface StartFormResolver {
  forActiveNote(): StartForm;
}

/**
 * tock's reminders: listing them, acting on one occurrence, and the alerts due now. Each alert
 * comes once, and none while the notice mode or a running menu bar app says the plugin shouldn't
 * show it. A reminder without a project starts only with one the user gives. Whether tock has
 * alerts at all is unknown, null, until it was asked.
 */
export interface ReminderResolver {
  readonly alertsSupported: boolean | null;
  list(period: ReminderPeriod): ResultAsync<ReminderOccurrence[], TockError>;
  done(id: number, day: string): ResultAsync<ReminderOccurrence, TockError>;
  snooze(id: number, day: string): ResultAsync<ReminderOccurrence, TockError>;
  start(
    occurrence: OccurrenceRef,
    askProject: () => Promise<string | null>,
  ): ResultAsync<Activity | null, TockError>;
  due(mode: NoticeMode): ResultAsync<ReminderAlert[], TockError>;
}

/** The plugin's settings, read, changed and watched. Bad values are stored as defaults. */
export interface SettingsResolver {
  get(): Settings;
  onChange(listener: (current: Settings, previous: Settings) => void): () => void;
  save(change: Partial<Settings>): Promise<void>;
  detectTock(): Promise<string | null>;
}

/** The plugin's connection to tock over its lifetime. Nothing throws: a failure is returned. */
export interface SessionResolver {
  start(): Promise<Connection>;
  reconnect(): Promise<Connection>;
}

/**
 * Keeps what a view shows in step with tock's data, wherever it was changed. Only the newest
 * answer is rendered: one that arrives after a later query started is dropped.
 */
export interface QueryResolver {
  watch<T>(
    query: () => ResultAsync<T, TockError>,
    render: (state: QueryState<T>) => void,
  ): () => void;
}

/** The time views show, and one beat a second for every live duration while something runs. */
export interface TickResolver {
  now(): Date;
  subscribe(listener: (now: Date) => void): () => void;
}

/**
 * What the plugin asks of tock about activities. A failed call gives a TockError; a null key means
 * the running activity, or the last one.
 */
export interface TockGateway {
  info(): ResultAsync<TockInfo, TockError>;
  running(): ResultAsync<Activity | null, TockError>;
  report(filter: ReportFilter): ResultAsync<Activity[], TockError>;
  start(request: StartRequest): ResultAsync<Activity, TockError>;
  stop(): ResultAsync<Activity, TockError>;
  continueLast(): ResultAsync<Activity, TockError>;
  addNote(text: string, key: string | null): ResultAsync<Activity, TockError>;
  addTags(tags: readonly string[], key: string | null): ResultAsync<Activity, TockError>;
}

/**
 * tock's reminders, `tock remind …`, and whether its menu bar app runs and so shows them itself.
 * A day such as "2026-12-02" picks one occurrence of a repeating reminder. tock refuses to start a
 * reminder without a project unless given one. A failed call gives a TockError.
 */
export interface ReminderGateway {
  list(period: ReminderPeriod): ResultAsync<ReminderOccurrence[], TockError>;
  done(id: number, day: string): ResultAsync<ReminderOccurrence, TockError>;
  start(id: number, day: string, project: string | null): ResultAsync<Activity, TockError>;
  snooze(id: number, day: string): ResultAsync<ReminderOccurrence, TockError>;
  alerts(): ResultAsync<ReminderAlert[], TockError>;
  trayRunning(): ResultAsync<boolean, TockError>;
}

/** The vault's notes as activities link to them, by vault path such as "Projects/Sprint.md". */
export interface NotesRepository {
  activeNote(): string | null;
  linktext(path: string): string;
  property(path: string, key: string): unknown;
}

/**
 * The task line being acted on, as the editor or a command sees it; the delivery layer implements
 * it per call.
 */
export interface TaskLineGateway {
  readonly notePath: string;
  readonly text: string;
  edit(change: LineEdit): void;
}

/**
 * Where the settings outlive the session. What it loads is unchecked, and nothing on the first run.
 */
export interface SettingsRepository {
  load(): Promise<unknown>;
  save(settings: Settings): Promise<void>;
}

/** Tells the user that a reminder is due, offering to act on it. */
export interface ReminderNotifier {
  notify(alert: ReminderAlert): void;
}

/** Finds the tock binary on this machine. */
export interface BinaryGateway {
  locate(): Promise<string | null>;
}

/** Changes to files outside the vault, such as tock's data file, reported debounced. */
export interface FileWatchGateway {
  watch(targets: readonly WatchTarget[], onChange: () => void): Disposable;
}

/** The current time and timers, so tests can move both by hand. */
export interface TimeProvider {
  now(): Date;
  every(ms: number, task: () => void): Disposable;
  after(ms: number, task: () => void): Disposable;
}

/** Numbers in [0, 1), as Math.random gives them, so tests can pin them down. */
export interface RandomProvider {
  next(): number;
}
