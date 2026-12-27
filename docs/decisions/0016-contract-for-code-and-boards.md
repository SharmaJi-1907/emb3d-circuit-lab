# 0016 — The contract for code, boards and meters

- **Status:** Proposed (2026-12-27). Built at the owner's request to make the full version; the owner still has to review the contract itself
- **Date:** 2026-12-27

## Context

The code lab, the virtual Uno and the 3D boards need new messages and data types. Two bugs waited for the owner's yes because they need new fields: D63 (meters jump) and D65 (a closed switch looks open).

## Options considered

1. **One general "run this command" message to the host.** Little to write, but the window could then ask for anything.
2. **A named call for each job.** ✅ Chosen. The main process can check every argument, and the window stays sandboxed.

## Decision

- `Host.code` has one call for each job: build, packs, libraries, ports, upload, serial, the connection doctor. Ports and programs are named by tickets, never by paths.
- Building and uploading stay separate. An upload is never stopped or repeated by itself.
- The simulator gets `program` and `serial-in`, and answers with `serial-out` and `program-failed`.
- `Host.showing` (added later the same day, after a tester got round the trust question): the window says which project it has now, by its ticket. The main process used to guess it from the calls to open and save.
- **Debugging** (added later the same day). A build can be made for debugging, and then its result has `DebugInfo`: which address belongs to which line, the functions, the variables and where they are kept. The simulator gets it with `program`, and new messages `stops` and `debug` (go on, next line, into, out, pause). It answers with `stopped`: the registers and a copy of the chip's memory. It only decides where to stop; the window reads the variables. A build for debugging cannot be uploaded: its ticket is refused, because it is not the program for the real board.
- `Frame.meters` holds averages and RMS values, and the average power of each part (`meanWatts`, added later the same day). `PartDef.symbolOn` is the picture of a closed switch.
- `Project.sketch` holds the user's code. On the disk it is the folder `sketch`, with ordinary files ([ADR 0014](0014-project-format.md)).
- A board is data (`BoardDef`): pins, facts and the pieces of its 3D model, each with a source.

## Consequences

- One sketch for each project at first. Two boards with different programs need a later addition.
- A project with code, opened by an older Anu, keeps its code but does not show it.
- Only programs for boards of the pack `arduino:avr` can be debugged. The lines to stop at are not saved in the project; that would change the file format.
- Known gaps in the board data: a light can only follow a board pin or the power, so the TX and RX lights stay dark, and an outline has straight edges only.
