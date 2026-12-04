import { type FSWatcher, watch } from "node:fs";
import { basename, dirname } from "node:path";
import type { Disposable, FileWatchGateway } from "../../core/ports/ports.ts";
import type { WatchTarget } from "../../core/models/tock-info.ts";

const DEBOUNCE_MS = 250;

/**
 * A file is watched through its folder: tock saves by writing a temp file and renaming it,
 * which would end a watch on the file itself.
 */
export class NodeFileWatchGateway implements FileWatchGateway {
  watch(targets: readonly WatchTarget[], onChange: () => void): Disposable {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const changed = (): void => {
      clearTimeout(timer);
      timer = setTimeout(onChange, DEBOUNCE_MS);
    };

    const watchers = targets.flatMap((target) => {
      const watcher = open(target, changed);
      return watcher === null ? [] : [watcher];
    });

    return {
      dispose: () => {
        clearTimeout(timer);
        for (const watcher of watchers) {
          watcher.close();
        }
      },
    };
  }
}

/** A path that doesn't exist yet is skipped; the slow poll covers it. */
function open(target: WatchTarget, changed: () => void): FSWatcher | null {
  try {
    const watcher =
      target.kind === "directory"
        ? watch(target.path, { recursive: true }, changed)
        : watch(dirname(target.path), (_event, file) => {
            if (file !== null && isRelated(file, basename(target.path))) {
              changed();
            }
          });
    watcher.on("error", () => {
      watcher.close();
    });
    return watcher;
  } catch {
    return null;
  }
}

/** `tock.db` also changes through `tock.db-wal`; `-shm` changes on every read, so it is ignored. */
export function isRelated(file: string, name: string): boolean {
  return file.startsWith(name) && !file.endsWith("-shm");
}
