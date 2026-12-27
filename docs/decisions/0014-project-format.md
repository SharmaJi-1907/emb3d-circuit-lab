# 0014 — A project is a folder of readable, versioned files

- **Status:** Accepted (2026-12-26)
- **Date:** 2026-12-26

## Context

People keep projects for years, share them and put them in Git. A format is hard to change once people have files in it. The website's saved circuits have no version number.

## Options considered

1. **One database file (SQLite).** Safe and fast, but not readable, and Git cannot merge it.
2. **Another tool's format**, such as Wokwi's `diagram.json`. It has no place for our values and probes. It can be imported and exported later.
3. **A folder of JSON files of our own.** ✅ Chosen.

## Decision

- `anu.json` says what the folder is. `circuit.json` holds the parts, wires, junctions and probes. The user's code will be ordinary sketch files beside them.
- Every file has `formatVersion` and `minReaderVersion`. A project that is too new opens read-only.
- **Any project saved by a released version opens in every later version.** A step that converts an old version is never removed, and one sample project of each released version stays in the tests.
- What this version does not know is kept and written back.
- Each item has a permanent ID and its own line, sorted by ID, so one change is one line in Git.
- Connections are stored as "this pin to that pin". They are never worked out from positions.
- A file is written beside the old one, flushed to the disk, and then swapped in. Unsaved work goes to `.anu/autosave.json` and never over the project.

## Consequences

- Changing the format needs the owner's review.
- Two people editing the same project at the same time is not supported.
