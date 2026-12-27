# 0015 — Answers come from data, on the user's computer

- **Status:** Accepted

## Context

Anu answers questions about electronics. It has to work offline, and a wrong answer can destroy a part.

## Decision

- Pins, values, calculations and circuit checks come from Anu's own data, each with its source. No model and no internet are needed.
- When Anu has no data, it says so.
- A small language model that explains these facts may be added later, as an optional download that runs on the user's computer. It ships only if it gives better answers in our tests.
- An assistant never flashes a board and never changes files by itself.

## Consequences

- Answers are exact, but simpler than those of a large online service.
