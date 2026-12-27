# 0012 — Bredbord's engine for live simulation, behind our own interface

- **Status:** Accepted (2026-12-26)
- **Date:** 2026-12-26
- **Replaces:** [ADR 0005](0005-simulator-engine.md)

## Context

ADR 0005 planned to write our own solver. Since then, free engines have appeared that run a circuit and an Arduino program together. We tested two of them ([EXPERIMENTS.md](../tracking/EXPERIMENTS.md)).

## Options considered

1. **Write our own.** Months of work before the first useful result.
2. **ngspice.** Accurate, but made for finished calculations, not for live changes together with a running program.
3. **Brownout.** Needed 4.8 s of work for one simulated second of our load test, and gave a wrong value for a Nano reading its own PWM.
4. **Bredbord's engine (MIT).** ✅ Chosen. 0.16 s for the same load. With the coil and P-channel MOSFET we added, the motor circuit is within 0.01% of ngspice.

## Decision

- We keep a copy of the engine files we use in `packages/sim/vendor/bredbord`, at commit `ca2ef26`, with its licence and a list of our changes.
- Only `packages/sim` may import it. Everything else uses the messages in `packages/contract/src/sim.ts`.
- ngspice is the referee in tests. It is not part of the app.
- Every call has a time limit. When a circuit is too fast to follow, Anu says so.

## Consequences

- The engine is only weeks old, so our own tests protect us.
- Known limits: PWM above about 5 kHz is slower than we want, and some circuits with a capacitor across a MOSFET do not settle.
- The engine can be replaced without changing the window or the project files.
