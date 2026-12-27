# 0014 — A project is a folder of readable files

- **Status:** Accepted

## Context

People keep projects for years, share them and put them in Git. A format is hard to change once people have files in it.

## Decision

- `anu.json` says what the folder is. `circuit.json` holds the parts, wires, junctions and probes. The user's code is in the folder `sketch`, as ordinary files.
- Every file has `formatVersion` and `minReaderVersion`. A project that is too new opens read-only.
- **A project saved by a released version opens in every later version.** One sample project of each released version stays in the tests.
- What a version does not know is kept and written back.
- Each item has a permanent ID and its own line, sorted by ID, so one change is one line in Git.
- Connections are stored as "this pin to that pin", never worked out from positions.
- A file is written beside the old one, flushed to the disk, and then swapped in. Unsaved work goes to `.anu/autosave.json` and never over the project.

## Consequences

- A change of the format needs a review by the maintainers.
- Two people cannot edit the same project at the same time.
