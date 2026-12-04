export type RefreshMode = "watch" | "poll";

/** When Obsidian shows reminder notices: by default only while the menu bar app doesn't. */
export type NoticeMode = "no-tray" | "always" | "never";

/** The plugin's settings, as saved. `tockPath` is empty until tock is found or set. */
export interface Settings {
  readonly tockPath: string;
  readonly refreshMode: RefreshMode;
  readonly pollSeconds: number;
  readonly showStatusBar: boolean;
  readonly projectProperty: string;
  readonly linkActiveNote: boolean;
  readonly taskButtons: boolean;
  readonly reminderNotices: NoticeMode;
}

export const DEFAULT_SETTINGS: Settings = {
  tockPath: "",
  refreshMode: "watch",
  pollSeconds: 30,
  showStatusBar: true,
  projectProperty: "tock-project",
  linkActiveNote: true,
  taskButtons: true,
  reminderNotices: "no-tray",
};

export const POLL_SECONDS = { min: 5, max: 3600 } as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function booleanOr(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function trimmedOr(value: unknown, fallback: string): string {
  return typeof value === "string" ? value.trim() : fallback;
}

export function refreshMode(value: unknown): RefreshMode {
  return value === "poll" ? "poll" : "watch";
}

export function noticeMode(value: unknown): NoticeMode {
  return value === "always" || value === "never" ? value : DEFAULT_SETTINGS.reminderNotices;
}

export function clampPollSeconds(value: unknown): number {
  const seconds = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(seconds)) {
    return DEFAULT_SETTINGS.pollSeconds;
  }
  return Math.min(POLL_SECONDS.max, Math.max(POLL_SECONDS.min, Math.round(seconds)));
}

/** Reads saved plugin data defensively: unknown keys are dropped, bad values get defaults. */
export function normalizeSettings(raw: unknown): Settings {
  const data = isRecord(raw) ? raw : {};
  const projectProperty = trimmedOr(data["projectProperty"], "");
  return {
    tockPath: trimmedOr(data["tockPath"], DEFAULT_SETTINGS.tockPath),
    refreshMode: refreshMode(data["refreshMode"]),
    pollSeconds:
      data["pollSeconds"] === undefined
        ? DEFAULT_SETTINGS.pollSeconds
        : clampPollSeconds(data["pollSeconds"]),
    showStatusBar: booleanOr(data["showStatusBar"], DEFAULT_SETTINGS.showStatusBar),
    projectProperty: projectProperty === "" ? DEFAULT_SETTINGS.projectProperty : projectProperty,
    linkActiveNote: booleanOr(data["linkActiveNote"], DEFAULT_SETTINGS.linkActiveNote),
    taskButtons: booleanOr(data["taskButtons"], DEFAULT_SETTINGS.taskButtons),
    reminderNotices: noticeMode(data["reminderNotices"]),
  };
}
