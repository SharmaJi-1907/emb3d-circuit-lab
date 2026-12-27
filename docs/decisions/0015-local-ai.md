# 0015 — The AI runs on the user's computer, and facts come from data

- **Status:** Accepted (2026-12-26)
- **Date:** 2026-12-26
- **Replaces:** [ADR 0007](0007-ai-assistant.md)

## Context

ADR 0007 planned an AI on a server, with access approved by an admin. Anu has no server and must work offline.

## Options considered

1. **A hosted model.** Better answers, but it needs the internet and somebody has to pay.
2. **A small model trained to know the facts.** Studies found that models trained on new facts invent more.
3. **Exact data first, and a small local model that explains it.** ✅ Chosen.

## Decision

- Pins, values, calculations and circuit checks come from Anu's own data, each with its source. This works without any model.
- A small model on the user's computer explains those facts in simple words. We fine-tune it on Kaggle's free computers.
- The test questions are written before the training. **Our model ships only if it beats the untrained one.** If it does not, Anu ships without a model.
- The AI never uses the internet, never flashes a board and never changes files by itself.

## Consequences

- Answers are simpler than those of a large online model.
- The model is an optional download of about 400 MB or 1.3 GB.
- It comes last, because the data from the other parts is what it explains.
