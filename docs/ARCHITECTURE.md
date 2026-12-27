# Architecture

Anu is a desktop app made of small packages. Each one has one job, and they all talk through shared types.

```
WINDOW (packages/ui)          MAIN PROCESS (apps/desktop/src)      SIMULATOR PROCESS (packages/sim)
sandboxed, no Node      <->   main.ts     window, dialogs     ->   starts, checks and restarts it
draws, edits, asks            projects.ts folders and tickets
      ^                       helper.ts   keeps the simulator alive            ^
      |                                                                        |
      +------------ a direct message port for live data -----------------------+
```

The simulator has its own process, so a crash or an endless loop there cannot freeze the window or lose work.

## Packages

| Package | Job | May import |
|---|---|---|
| `packages/contract` | Types for circuits, parts, boards, simulator messages and the host | Nothing |
| `packages/boards` | Boards as data: pins, facts and the shape of the 3D model | `contract` |
| `packages/parts` | Parts as data: symbol, pins, body, facts and sources | `contract`, `boards` |
| `packages/document` | The project: commands, undo, nets, file format. `@anu/document/disk` does the safe saving and is for the main process only | `contract` |
| `packages/sim` | Runs a circuit and sends its values. The only package that uses `vendor/bredbord` | `contract`, `parts`, `boards` |
| `packages/build` | Builds code and installs board packs and libraries, with arduino-cli. Main process only | `contract`, `document` |
| `packages/devices` | Real boards: ports, serial monitor, upload, connection check. Main process only | `contract`, `document`, `build` |
| `packages/search` | Exact answers from Anu's own data, each with its source | `contract`, `parts`, `boards` |
| `packages/ui` | The window. It reaches the computer only through `Host` | `contract`, `document`, `parts`, `boards`, `search` |
| `apps/desktop` | Electron: main process, preload script, trust in projects, installers | All of them |

`apps/website` holds the older browser demo. It works on its own and gets no new features.

## How a change travels

1. A click becomes a **command** (`doc.run(name, command)`). The document works out what changes, and remembers the item before and after for undo.
2. `netsOf()` finds which pins are joined and makes a **netlist** with a new `rev` number.
3. The window sends it to the simulator, which keeps the voltages on capacitors and goes on.
4. The simulator sends **frames** about 60 times a second: volts per net, amps per pin, glow, displays, warnings and the oscilloscope. At most two wait to be drawn; the rest are dropped, so nothing piles up.
5. The window ignores a frame about an older `rev`.

## The 3D breadboard

The schematic is the only description of a circuit. `packages/ui/src/bench` places the parts on a breadboard and works out the wires from it. The project stores only the places that a user changed. The breadboard can therefore never disagree with the schematic.

3D models are built from data in `packages/ui/src/models` and `packages/boards`. There are no downloaded model files.

## Where new code goes

| You are adding | Put it in |
|---|---|
| A part | Data in `packages/parts/src`, and its behaviour in `packages/sim/src` |
| A board | A folder in `packages/boards/src`, and a line in its `index.ts` |
| Something a user can do to a circuit | A command in `packages/document/src/edits.ts` |
| A screen | A folder in `packages/ui/src`, and an entry in `packages/ui/src/index.ts` |
| Something only the computer can do | `Host` in the contract, then `apps/desktop` |

[CONTRIBUTING.md](../CONTRIBUTING.md) describes parts and boards step by step.

## Read more

- Design decisions: [decisions/](decisions/)
- Project files: [ADR 0014](decisions/0014-project-format.md)
- Safety: [SECURITY_RULES.md](rules/SECURITY_RULES.md)
