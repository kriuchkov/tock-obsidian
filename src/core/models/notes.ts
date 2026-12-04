import { parseDay } from "./calendar.ts";

/**
 * What a note offers a new activity: the project its project property names, and a wikilink to it
 * for the activity's notes.
 */
export interface NoteContext {
  readonly project: string | null;
  readonly link: string | null;
}

export const NO_NOTE: NoteContext = { project: null, link: null };

/** A frontmatter value names a project when it is text that isn't blank. */
export function projectName(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

export function noteLink(linktext: string): string {
  return `[[${linktext}]]`;
}

/** The day a daily note is for, when its name is a date such as 2026-12-02. */
export function noteDay(path: string): Date | null {
  return parseDay(path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/, ""));
}

/** A stable slot in a small palette, so a project keeps its color in every view (FNV-1a). */
export function colorSlot(project: string, slots: number): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < project.length; i++) {
    hash ^= project.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % slots;
}
