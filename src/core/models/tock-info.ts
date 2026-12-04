/** What `tock config --json` reports. Paths are absolute; empty means not applicable. */
export interface TockInfo {
  readonly version: string;
  readonly backend: string;
  readonly dataPath: string;
  readonly notesPath: string;
  readonly remindersPath: string;
}

/** A file or folder whose changes mean tock's data changed. */
export interface WatchTarget {
  readonly path: string;
  readonly kind: "file" | "directory";
}

/** The files whose changes mean tock's data changed. TimeWarrior keeps a folder of month files. */
export function watchTargets(info: TockInfo): WatchTarget[] {
  const targets: WatchTarget[] = [];
  if (info.dataPath !== "") {
    targets.push({
      path: info.dataPath,
      kind: info.backend === "timewarrior" ? "directory" : "file",
    });
  }
  if (info.notesPath !== "") {
    targets.push({ path: info.notesPath, kind: "directory" });
  }
  if (info.remindersPath !== "") {
    targets.push({ path: info.remindersPath, kind: "file" });
  }
  return targets;
}
