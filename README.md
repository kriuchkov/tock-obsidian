# Tock for Obsidian

<p align="center">
  <a href="manifest.json">
    <img src="https://img.shields.io/github/manifest-json/v/kriuchkov/tock-obsidian?style=flat-square&label=version" alt="Version" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="License" />
  </a>
  <a href="https://obsidian.md">
    <img src="https://img.shields.io/github/manifest-json/minAppVersion/kriuchkov/tock-obsidian?style=flat-square&logo=obsidian&label=Obsidian" alt="Obsidian" />
  </a>
  <a href="https://github.com/kriuchkov/tock">
    <img src="https://img.shields.io/badge/tock-2.x-0A84FF?style=flat-square" alt="tock" />
  </a>
  <img src="https://img.shields.io/badge/desktop-only-555?style=flat-square" alt="Desktop only" />
</p>

<p align="center">
  <a href="#features"><strong>Features</strong></a>
  <span>&nbsp;•&nbsp;</span>
  <a href="#setup"><strong>Setup</strong></a>
  <span>&nbsp;•&nbsp;</span>
  <a href="#tasks"><strong>Tasks</strong></a>
  <span>&nbsp;•&nbsp;</span>
  <a href="#code-blocks"><strong>Code blocks</strong></a>
  <span>&nbsp;•&nbsp;</span>
  <a href="#development"><strong>Development</strong></a>
  <span>&nbsp;•&nbsp;</span>
  <a href="#license"><strong>License</strong></a>
</p>

## Features

<img src="assets/demo.svg" width="100%" alt="Tock for Obsidian: the calendar, the daily note with the sidebar, the start form, code blocks, a project note, settings, commands and how it talks to tock" />
<p align="center"><sub>Screens from the plugin's design mockups.</sub></p>

<details>
<summary><b>calendar</b>: the week on an hour grid, and the details of the picked activity</summary>
<br />
<img src="assets/demo_calendar.png" width="100%" alt="The week view with activity blocks and the details of the running one" />
</details>
<details>
<summary><b>daily note</b>: tasks with their time, a live report block, the sidebar and the status bar</summary>
<br />
<img src="assets/demo_workspace.png" width="100%" alt="A daily note with tracked tasks and a report block, next to the Tock sidebar" />
</details>
<details>
<summary><b>start</b>: a new activity, or one of the recent ones again</summary>
<br />
<img src="assets/demo_start.png" width="100%" alt="The start form with project, description, tags, start time and the recent activities" />
</details>
<details>
<summary><b>code blocks</b>: <code>report</code>, <code>current</code> and <code>remind list</code> in a note, kept up to date</summary>
<br />
<img src="assets/demo_blocks.png" width="100%" alt="tock code blocks: a day timeline, project totals, an activity list, reminders and a live timer" />
</details>
<details>
<summary><b>project note</b>: tasks tracked to the note's project, with their time</summary>
<br />
<img src="assets/demo_project.png" width="100%" alt="A project note with tracked tasks and a report of the project's time" />
</details>
<details>
<summary><b>settings</b>: the tock binary, refresh, the status bar, notes and tasks</summary>
<br />
<img src="assets/demo_settings.png" width="100%" alt="The plugin's settings tab" />
</details>
<details>
<summary><b>commands</b>: the command palette, the status bar, notices and task states</summary>
<br />
<img src="assets/demo_states.png" width="100%" alt="The command palette, status bar states, notices and the states of a task line" />
</details>
<details>
<summary><b>how it works</b>: the plugin runs your tock and shows what it returns</summary>
<br />
<img src="assets/demo_how.png" width="100%" alt="How the plugin talks to tock: the CLI, the activity service and the backend" />
</details>

**Tock for Obsidian** starts, stops and shows [tock](https://github.com/kriuchkov/tock) activities
without leaving Obsidian. It runs the `tock` you already have, with your backend, data file and
working hours, so what you do here shows up in the terminal, the menu bar app and the MCP server,
and what you do there shows up here.

Features include:

- **Calendar** - A day or a week on an hour grid in project colors, with each activity's details
- **Tasks** - ▶ after an open task tracks it; tracked tasks show their time
- **Sidebar** - The running activity, today's activities, the week's total and coming reminders
- **Status bar** - The running activity and its timer; click to stop, start or continue
- **Start form** - Project suggestions, tags, a start time, or a recent activity again
- **Code blocks** - Read-only tock commands in a note, kept up to date
- **Reminders** - Start, snooze or mark done from the sidebar, or from a notice when one is due
- **Commands** - Start, stop, continue, add a note or tags; hotkeys in Settings → Hotkeys
- **Stays current** - Watches tock's data files, or checks on a timer

## Setup

1. Install tock 2.x (`brew install tock`) and run it once in a terminal.
2. In Obsidian, open Settings → Community plugins → Browse, find **Tock**, install it and turn it
   on. It is also [in the community directory](https://community.obsidian.md/plugins/tock).
3. The plugin looks for tock in `/opt/homebrew/bin`, `/usr/local/bin`, `~/go/bin`,
   `~/.local/bin` and `PATH`; elsewhere, set its path in Settings → Tock.

To install by hand instead, copy `main.js`, `manifest.json` and `styles.css` from the
[latest release](https://github.com/kriuchkov/tock-obsidian/releases/latest) into
`<vault>/.obsidian/plugins/tock/`.

An older tock hides what it can't do: without `tock config` the plugin checks on a timer instead
of watching files, without activity keys the calendar can't add notes and tags, and without
`remind alerts` there are no reminder notices. Notices show by default only while tock's menu
bar app isn't running, since it shows its own.

## Files outside the vault

The plugin works with files outside your vault, through tock:

- It runs the `tock` binary, without a shell, to read and change activities. tock reads and
  writes its own data, wherever your tock config keeps it.
- To find tock, it checks whether the folders listed above hold an executable `tock`.
- It watches the data files and folders that `tock config` reports, to refresh when they change.
  It doesn't read them.

It makes no network requests and sends no telemetry.

## Tasks

```markdown
---
tock-project: Backend
---

- [ ] Pagination for /activities #api
```

▶ starts an activity with the note's project, the task text as the description and its `#tags`
as tags; a note without a project opens the start form filled in. The task gets a block id,
`^tock-7m1q`, and the activity notes a link to it, `[[Sprint#^tock-7m1q]]`, so the task finds its
time again after a rename or a move to another note. Live Preview hides the id until the cursor is
on the line.

The editor menu and the commands do the same for the task under the cursor, or link it to the
running activity. Buttons and times show in the editor, not in Reading view.

## Code blocks

The body is a tock command line without `tock` and `--json`. Only `report`, `current` and
`remind list` run, so opening a note never changes your log.

````markdown
```tock
report --today
```
````

- `report` takes `--today`, `--yesterday`, `--week`, `--month`, `--quarter`, `--year`, `--date`,
  `--from`/`--to`, `-p`/`--project`, `-d`/`--description` and `-s`/`--summary`. One day shows a
  timeline, project totals and the activities; longer periods list the days; `--summary` shows
  a table of projects.
- `current` shows the running activity with a live timer.
- `remind list` shows overdue reminders and those of the next 7 days; `--today`, `--week` or
  `--overdue` narrow it.
- In a daily note (named like `2026-12-02`) the periods count from the note's date, so an old note
  keeps showing its own day.

## Development

Node 24 or later.

```bash
npm install
npm run dev        # rebuild main.js on change
npm run format     # wrap the code at 100 columns with Prettier
npm run check      # typecheck, lint, format check, tests with coverage
npm run build      # production main.js
TOCK_BIN=$(command -v tock) npm test   # also the contract tests, against a real tock
```

Tests run on Node's own runner, without a build step or a test library. Every test is a table of
cases; ports are doubled with `mockOf` from `test/support`, and hand-written fakes stand in for
tock's log, the clock and an editor line. The contract tests run the CLI adapter against a real
tock with a throwaway HOME. `check` fails below 100% coverage, leaving out by name what needs
Obsidian (`main.ts`, `app/`, `adapters/obsidian`) and the thin OS calls in `adapters/system`.

A release sets its version in `package.json` and `manifest.json` and adds
`"<version>": "<minAppVersion>"` to `versions.json`, keeping the earlier lines: Obsidian reads
that file to offer an older Obsidian the newest release it can run. Pushing the tag, the bare
version, runs `.github/workflows/release.yml`: it checks, builds and attests `main.js`,
`manifest.json` and `styles.css`, and drafts the release with them.

### Layout

Hexagonal: everything points inward to `core`, and `test/architecture.test.ts` fails when an
import breaks that.

```
src/
  core/
    models/        plain values and rules: activities, durations, tasks, reminders, settings
    ports/         what the services offer (…Resolver) and what they need (…Gateway,
                   …Repository, …Provider, …Notifier)
    errors/        TockError: a kind and a message, carried in a Result
  services/        activity, reminder, session, live; shared: store, queue, command runner
  adapters/
    tock-cli/      the tock CLI over Node
    system/        clock, timers, randomness, file watching, finding the binary
    obsidian/      notes and plugin storage over Obsidian's API
  app/
    obsidian/      the UI: status bar, views, code blocks, commands, editor buttons
    runtime/       the composition root: builds everything, then starts timers and watchers
  main.ts          Obsidian's entry point
```

- A service reaches another subdomain through a port; adapters don't import each other; the UI
  sees ports and models only.
- `core` and `services` read no clock and no `Math.random`: they get `TimeProvider` and
  `RandomProvider`.
- A call that can fail returns a [neverthrow](https://github.com/supermacro/neverthrow) `Result`.
  Adapters turn what Node throws into a `TockError`, and nothing above them catches.
- Rules such as "starting stops the running activity" stay in tock; the plugin runs tock
  commands and shows what they return.

## License

[MIT](LICENSE)
