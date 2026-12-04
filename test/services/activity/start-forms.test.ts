import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Settings } from "../../../src/core/models/settings.ts";
import type { StartForm } from "../../../src/core/models/tracking.ts";
import type { NotesRepository } from "../../../src/core/ports/ports.ts";
import { StartForms } from "../../../src/services/activity/start-forms.ts";
import { settings } from "../../support/builders.ts";
import { mockOf, type Mocked } from "../../support/mocks.ts";

describe("StartForms.forActiveNote", () => {
  const cases: {
    name: string;
    settings: Partial<Settings>;
    setup: (notes: Mocked<NotesRepository>) => void;
    want: StartForm;
  }[] = [
    {
      name: "the active note's project and link, linked as the settings say",
      settings: { projectProperty: "client", linkActiveNote: false },
      setup: (notes) => {
        notes.activeNote.mock.mockImplementation(() => "Projects/Sprint.md");
        notes.property.mock.mockImplementation((path, key) =>
          path === "Projects/Sprint.md" && key === "client" ? " Backend " : undefined,
        );
        notes.linktext.mock.mockImplementation((path) => path.replace(/\.md$/, ""));
      },
      want: {
        note: { project: "Backend", link: "[[Projects/Sprint]]" },
        linkNote: false,
        prefill: null,
      },
    },
    {
      name: "no note open",
      settings: {},
      setup: (notes) => {
        notes.activeNote.mock.mockImplementation(() => null);
      },
      want: { note: { project: null, link: null }, linkNote: true, prefill: null },
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      const notes = mockOf<NotesRepository>();
      tc.setup(notes);
      assert.deepEqual(new StartForms(notes, settings(tc.settings)).forActiveNote(), tc.want);
    });
  }
});
