# 0012 — The simulation engine

- **Status:** Accepted

## Context

Anu needs an engine that runs a circuit and a program together, in real time, and reacts to changes while it runs.

## Decision

- Anu uses a **changed copy of the engine of Bredbord**, which is published under the MIT licence. It was chosen for its speed and accuracy in our tests.
- The copy is in `packages/sim/vendor/bredbord`, at commit `ca2ef26`, with its licence and [a list of our changes](../../packages/sim/vendor/bredbord/README.md).
- Only `packages/sim` may import it. Everything else uses the messages in `packages/contract/src/sim.ts`.
- Results are checked against formulas and against ngspice. ngspice is used in tests only and is not part of the app.
- Every call has a time limit. When a circuit is too fast to follow, Anu says so.

## Consequences

- Very fast switching, such as PWM at 20 kHz, runs slower than real time.
- The engine can be replaced without changing the window or the project files.
