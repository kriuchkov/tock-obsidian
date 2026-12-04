import type { Plugin } from "obsidian";
import { ObsidianNotes } from "../../adapters/obsidian/notes.ts";
import { PluginDataStorage } from "../../adapters/obsidian/storage.ts";
import { NodeBinaryGateway } from "../../adapters/system/binary-locator.ts";
import { NodeFileWatchGateway } from "../../adapters/system/fs-watcher.ts";
import { mathRandom, systemTime } from "../../adapters/system/timers.ts";
import { NodeProcessRunner } from "../../adapters/tock-cli/process-runner.ts";
import { TockCli } from "../../adapters/tock-cli/tock-cli.ts";
import { TockReminders } from "../../adapters/tock-cli/tock-reminders.ts";
import type { Disposable } from "../../core/ports/ports.ts";
import { Reports } from "../../services/activity/reports.ts";
import { StartForms } from "../../services/activity/start-forms.ts";
import { TaskTimes } from "../../services/activity/task-times.ts";
import { TaskTracking } from "../../services/activity/tasks.ts";
import { Tracker } from "../../services/activity/tracker.ts";
import { LiveQueries } from "../../services/live/live-query.ts";
import { Ticker } from "../../services/live/ticker.ts";
import { ReminderNotices } from "../../services/reminder/notices.ts";
import { Reminders } from "../../services/reminder/reminders.ts";
import { AutoRefresh, refreshPlan } from "../../services/session/auto-refresh.ts";
import { Session } from "../../services/session/session.ts";
import { SettingsService } from "../../services/session/settings.ts";
import { CommandRunner } from "../../services/shared/command-runner.ts";
import type { UseCases } from "../obsidian/context.ts";
import { ReminderActions } from "../obsidian/reminder-actions.ts";

/** The use cases, ready for the UI, and what stops them when the plugin unloads. */
export interface Runtime extends Disposable {
  readonly useCases: UseCases;
  readonly reminderActions: ReminderActions;
}

/** The composition root: the only code that names concrete adapters. */
export async function loadRuntime(plugin: Plugin): Promise<Runtime> {
  const time = systemTime;
  const settings = new SettingsService(new PluginDataStorage(plugin), new NodeBinaryGateway());
  await settings.load();

  // Built before anything reads the revision, so the tracker clears its cache before views re-read.
  const runner = new CommandRunner(time);
  const queries = new LiveQueries(runner.revision);
  const tock = { runner: new NodeProcessRunner(), binary: () => settings.get().tockPath };
  const activities = new Tracker({ gateway: new TockCli(tock), runner, time });
  const reminders = new Reminders({
    gateway: new TockReminders(tock),
    runner,
    tracker: activities,
    time,
  });
  const reminderActions = new ReminderActions(plugin.app, reminders);
  const notes = new ObsidianNotes(plugin.app);

  const autoRefresh = new AutoRefresh(
    { target: activities, watcher: new NodeFileWatchGateway(), time },
    refreshPlan(settings.get()),
  );
  const ticker = new Ticker({ tracker: activities, time });
  const notices = new ReminderNotices({
    reminders,
    tracker: activities,
    settings,
    notifier: reminderActions,
    time,
  });
  const session = new Session({ settings, tracker: activities, autoRefresh, time });
  const tasks = new TaskTracking({
    tracker: activities,
    times: new TaskTimes(activities, queries, time),
    notes,
    settings,
    random: mathRandom,
  });

  // Started once everything is built, stopped in reverse: nothing runs on a half-built graph.
  autoRefresh.start();
  ticker.start();
  notices.start();

  return {
    useCases: {
      activities,
      reports: new Reports(activities, time),
      queries,
      time: ticker,
      reminders,
      tasks,
      startForms: new StartForms(notes, settings),
      settings,
      session,
    },
    reminderActions,
    dispose: () => {
      session.dispose();
      notices.dispose();
      ticker.dispose();
      autoRefresh.dispose();
    },
  };
}
