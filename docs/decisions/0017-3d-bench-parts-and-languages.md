# 0017 — A 3D breadboard, parts with a body and facts, and more languages

- **Status:** Proposed (2026-12-27). The owner asked for all of it and approved the design; the owner still has to review the contract, the file format and the flashing
- **Date:** 2026-12-27

## Context

The owner tried the first version and named what is missing: it does not look professional, there are too few parts and boards, a circuit can only be seen as a flat drawing, and only Arduino C++ can be written. They approved a new design from pictures. They do not want PDF data sheets, only our own data taken from them.

## Options considered

For the 3D view of a circuit:

1. **A second kind of project, drawn on a breadboard.** The breadboard and the drawing could then disagree.
2. **One circuit, two views.** ✅ Chosen. The schematic says what is joined to what. The breadboard is worked out from it, and the user may move parts on it.

For the data sheets:

1. **Ship the makers' PDFs.** Most makers do not allow it, and they are large.
2. **Facts in our own words, each with its source, and a link to the maker.** ✅ Chosen.

For 3D models:

1. **Download model files.** Their licences and quality differ, and they are large.
2. **Models made in code from a few sizes.** ✅ Chosen, as for the boards ([ADR 0016](0016-contract-for-code-and-boards.md)).

## Decision

- `PartDef` gets `body` (its shape, its size and where its legs go, counted in breadboard holes), `facts` (its data sheet) and `page` (the maker's page). A pin gets `role` and `about`.
- `Circuit.bench` holds only the places of parts that the user moved on the breadboard. It is optional in `circuit.json`. It never changes what is joined to what: a test compares the breadboard with the schematic for random circuits.
- `Part.made` is a number that says in which order the parts were added. The breadboard places them in that order, so it looks the same after saving and opening. It is optional too; a project without it stays as it is.
- `Frame.shown` is what displays show, and `Frame.turned` is how far motors and servos have turned.
- The window has five screens: Design, Library, Code, Learn and Ask. Library replaces "3D Boards" and shows boards and parts in the same way.
- Bredbord's sensors, displays, motors and boards (MIT) are taken into our copy of its engine ([ADR 0012](0012-simulation-engine.md)), with the changes we had made kept.
- A project may hold C, C++, assembly, MicroPython and Rust files. What cannot be built or flashed is not offered as if it could.

## Consequences

- Changing the format needs the owner's review. An older Anu opens a project with a `bench` list and keeps the list, but does not show it.
- The breadboard is one good way to build a circuit, not the only one. Perfboard and printed circuit boards are later work.
- A part without a body (ground, meters) is not on the breadboard, or is shown beside it.
- Every new part costs work: symbol, body, facts and a test against its data sheet.
