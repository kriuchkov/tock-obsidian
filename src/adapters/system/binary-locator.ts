import { access, constants } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import type { BinaryGateway } from "../../core/ports/ports.ts";

/**
 * Obsidian opened from the Dock gets launchd's short PATH, without Homebrew or Go,
 * so the usual install folders come before PATH.
 */
export function candidatePaths(home: string, pathVariable: string): string[] {
  const folders = [
    "/opt/homebrew/bin",
    "/usr/local/bin",
    join(home, "go", "bin"),
    join(home, ".local", "bin"),
    ...pathVariable.split(delimiter),
  ];
  return [...new Set(folders.filter((folder) => folder !== ""))].map((folder) =>
    join(folder, "tock"),
  );
}

export async function firstUsable(
  paths: readonly string[],
  usable: (path: string) => Promise<boolean>,
): Promise<string | null> {
  for (const path of paths) {
    if (await usable(path)) {
      return path;
    }
  }
  return null;
}

async function isExecutable(path: string): Promise<boolean> {
  try {
    await access(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export class NodeBinaryGateway implements BinaryGateway {
  locate(): Promise<string | null> {
    return firstUsable(candidatePaths(homedir(), process.env["PATH"] ?? ""), isExecutable);
  }
}
