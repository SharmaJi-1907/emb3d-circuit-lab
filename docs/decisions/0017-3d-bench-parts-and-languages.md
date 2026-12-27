# 0017 — A 3D breadboard, parts with a body, and more languages

- **Status:** Accepted

## Context

Beginners want to see a circuit as they would build it. Parts need more than a symbol: a body, limits and pins explained. Many people write C, assembly or Python.

## Decision

- **One circuit, two views.** The schematic says what is joined to what. The breadboard is worked out from it, and the user may move parts on it. A test compares both for random circuits.
- **Facts in place of PDF files.** Each part has its data in our own words, with sources and a link to the maker.
- **3D models are made in code** from a few sizes. No model files are downloaded.
- `PartDef` gets `body`, `facts` and `page`. A pin gets `role` and `about`.
- `Circuit.bench` holds only the places of parts that the user moved. `Part.made` is the order in which parts were added, so the breadboard looks the same after opening. Both are optional.
- `Frame.shown` is what displays show, and `Frame.turned` is how far motors and servos have turned.
- The window has five screens: Design, Library, Code, Learn and Ask.
- A project may hold C, C++, assembly, MicroPython and Rust files. What cannot be built or flashed is not offered as if it could.
- The virtual boards use components with their own licences, listed in [LICENCES.txt](../../packages/sim/assets/LICENCES.txt).

## Consequences

- An older Anu opens a project with a `bench` list and keeps it, but does not show it.
- The breadboard is one good way to build a circuit, not the only one. Perfboard is later work.
- Every new part needs a symbol, a body, facts and a test against its data sheet.
