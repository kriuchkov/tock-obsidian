import { NO_NOTE, noteLink, projectName, type NoteContext } from "../../core/models/notes.ts";
import type { StartForm } from "../../core/models/tracking.ts";
import type {
  NotesRepository,
  SettingsResolver,
  StartFormResolver,
} from "../../core/ports/ports.ts";

export function noteContext(
  notes: NotesRepository,
  path: string | null,
  projectProperty: string,
): NoteContext {
  if (path === null) {
    return NO_NOTE;
  }
  return {
    project: projectName(notes.property(path, projectProperty)),
    link: noteLink(notes.linktext(path)),
  };
}

export class StartForms implements StartFormResolver {
  readonly #notes: NotesRepository;
  readonly #settings: Pick<SettingsResolver, "get">;

  constructor(notes: NotesRepository, settings: Pick<SettingsResolver, "get">) {
    this.#notes = notes;
    this.#settings = settings;
  }

  forActiveNote(): StartForm {
    const { projectProperty, linkActiveNote } = this.#settings.get();
    return {
      note: noteContext(this.#notes, this.#notes.activeNote(), projectProperty),
      linkNote: linkActiveNote,
      prefill: null,
    };
  }
}
