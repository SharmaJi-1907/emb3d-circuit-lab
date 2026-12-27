# 0016 — The contract for code, boards and meters

- **Status:** Accepted

## Context

The code editor, the virtual boards and the 3D boards need shared messages and data types. The window must stay sandboxed.

## Decision

- `Host.code` has one call for each job: build, packs, libraries, ports, upload, serial and the connection check. The main process checks every argument. Ports and programs are named by tickets, never by paths.
- `Host.showing` tells the main process which project the window has, by its ticket.
- Building and uploading are separate. An upload is never stopped or repeated by itself.
- The simulator gets `program` and `serial-in`, and answers with `serial-out` and `program-failed`.
- **Debugging:** a build for debugging has `DebugInfo`: lines, functions and variables. The simulator decides where to stop, and the window reads the variables. Such a build cannot be uploaded.
- `Frame.meters` holds averages, RMS values and the average power of each part.
- `Project.sketch` holds the user's code ([ADR 0014](0014-project-format.md)).
- A board is data (`BoardDef`): pins, facts and the pieces of its 3D model, each with a source.

## Consequences

- A project has one program. Two boards with different programs need a later addition.
- Only programs for the virtual Uno and Nano can be debugged.
