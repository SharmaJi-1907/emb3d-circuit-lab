# Session log

One entry per work session, **newest first**. Anyone (AI or person) picking up the work reads the top entry. Add an entry at the end of every session, before proposing a commit ([AGENTS.md](../../AGENTS.md)).

Entry format:

```
## YYYY-MM-DD — short title
- Tool / who:
- Branch:
- Done:
- Tests run and results:
- Left open:
- Next step:
```

---

## 2026-12-27 — The redesign: a 3D breadboard, 142 parts, 23 boards, more languages

- **Tool / who:** Claude Code (Opus 5.6) as the lead of several agent teams (building, checking, testing), for the owner. The owner had tried Anu and said: it does not look professional, there are too few parts and boards, and circuits are flat. They asked for all of it by midnight.
- **Branch:** `feat/new-design`. Built in a working copy outside the repo, then copied in, committed and pushed. The owner gave the AI permission for git on this branch only; merging into `main` stays with the owner.
- **Done:**
  1. A new design for the whole window, a new Library, and a Learn screen with 28 examples (A2g).
  2. The circuit on a 3D breadboard, beside the schematic (A2d). It is worked out from the schematic, so the wiring is the same.
  3. 142 parts (before: 32) and 23 boards (before: 3), each with pins, limits, facts and sources, and a 3D model built from data (A2e). No PDFs: our own open data.
  4. Programs on a virtual Pico, Mega and ESP32, beside the Uno and Nano (A2f). The ESP32 runs MicroPython only.
  5. C, C++, assembly and MicroPython; tools to flash Arduino, Pico and ESP boards (A3d, A4b). **Never tried with a real board.** Rust (A3e) is not there: the owner asked for it, but it needs a large tool set of its own.
  6. Three independent testers: the breadboard's wiring, the parts' pins and values, and safety. What they found is fixed or in [BUGS.md](../tracking/BUGS.md).
  7. The shared contract grew ([ADR 0017](../decisions/0017-3d-bench-parts-and-languages.md)); the owner still has to review it.
- **Tests run and results:**
  - Lint 0 warnings, types clean. Unit tests: 5,048 passed with the real compilers for the Uno and the Pico; 1 skipped (a real download).
  - Window tests: 135 of 135, and then three times more: 405 of 405. Desktop tests: all 20 have passed on the final code. The one that wants real-time speed failed twice while the computer was busy (0.70 of real time at a load of 28) and passed alone (E40).
  - Tests were given more time to wait for something (30 s for a test, 10 s for an event), because the computer was busy with other work. No check and no speed limit was loosened. One limit counts processor time now in place of clock time.
  - An independent checker found no wrong wiring on the 3D breadboard: 28 examples and 1,200 random circuits ([EXPERIMENTS.md](../tracking/EXPERIMENTS.md)).
  - After copying into the repo, on a calm computer: 5,048 unit tests, 141 of 141 window tests and 20 of 20 desktop tests passed again (the 6 extra ones only take pictures).
  - Installers: `.deb` 103 MB, AppImage 128 MB. The AppImage was started, and three examples were run in it with the real simulator (Uno with a shift register, Uno with a distance sensor, Pico with MicroPython). **The `.deb` was not installed.**
  - Website: 213 of 220 passed. The 7 others, all in its 3D viewer, ran out of time on the busy computer and passed when run again one at a time. No file of the website was changed.
- **Left open:** no real board and no Windows computer was used; 17 boards feed a circuit but run no program; there is no perfboard; Rust; the open bugs D118 to D132 and E40; comparing the simulation with a real board.
- **Next step:** the owner goes through [CHECK_ANU.md](../guides/CHECK_ANU.md), reviews what [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) lists, decides about the three licences there, and merges.

## 2026-12-27 — The full version: virtual boards, code lab, debugger, 3D boards and Ask

- **Tool / who:** Claude Code (Opus 5.6) as the lead, with Fable agents, for the owner. The owner asked for the full version to be built today, with the common boards first.
- **Branch:** `chore/ci-github-actions`. Nothing is committed.
- **Done:**
  1. A1a: seven new examples, so the ten lab circuits are all there, each checked as the user gets it. All ten were inside the plan's limits at the first run.
  2. A virtual Uno and Nano that run real compiled programs (A1b).
  3. The Code screen: editor, build, packs, libraries, serial monitor, plotter (A3a), `pins.h` (A3b) and a debugger (A3c).
  4. The 3D Boards screen with the Uno, the Nano and the ESP32 DevKit (A2a, A2b).
  5. Tools for real boards: ports, upload, connection doctor (A4a). **Never tried with a real board.**
  6. The Ask screen: exact answers, no AI model (A5a).
  7. Two independent testers tried to break it. What they found is fixed or listed in [BUGS.md](../tracking/BUGS.md). The most serious, both fixed, were D102 (a stranger's project could be built without the question) and D115 (confident wrong answers from Ask).
  8. The shared contract grew ([ADR 0016](../decisions/0016-contract-for-code-and-boards.md)); the owner still has to review it.
  9. A sample program for a test held the owner's home folder in its debug data. It is taken out, and the script that builds it takes it out each time.
- **Tests run and results:** 
  - Lint 0 warnings, types clean, unit tests 1,674 passed and 1 skipped (the real download), with the real compiler.
  - Window tests 105 passed; desktop tests 12 passed, and one more was added after that. Then all of them four times over: 420 of 420 and 52 of 52.
  - Website: 214 of 220 passed at a load of 30 on 8 cores. The 6 others ran out of time, 5 of them in the 3D viewer; run again with one browser at a time, both of their files passed (24 of 24). All 220 had passed earlier the same day, and no file of the website was changed.
  - The installer builds: `.deb` 100 MB, AppImage 124 MB. The AppImage was started: an example is built, its program runs, and the 3D board shows. **The `.deb` was not installed.**
- **Left open:** no real board was connected; programs on a virtual ESP32 (A2c); comparing the simulation with a real board (step 4 of the plan); our own AI model (A5b); Windows; the GitHub workflow has never run; the open bugs above.
- **Next step:** the owner tries Anu (`npm run anu`), reviews the contract, the trust rule and uploading, and commits.

## 2026-12-27 — Anu: from plan to the first working version

- **Tool / who:** Claude Code (Opus 5.6) with several AI agents, for the owner. Started on 2026-12-26.
- **Branch:** `chore/ci-github-actions`, by the owner's choice. Nothing is committed yet.
- **Done:**
  1. The owner approved [ANU_PLAN.md](../planning/ANU_PLAN.md): a desktop app, Linux first. ADRs 0010 to 0015 are new; 0004 to 0007 and 0009 are marked as replaced.
  2. The first working Anu: `packages/contract`, `document`, `parts` (30 parts), `sim` (a changed copy of Bredbord's engine), `ui`, and `apps/desktop` (Electron).
  3. The Linux installer builds (100 MB). The app from it starts; the `.deb` itself was not installed.
  4. Two independent testers tried to break it. One looked at files and safety, one at electronics. What they found is fixed (D67 to D72 in [BUGS.md](../tracking/BUGS.md)) or listed there (D63, D65, D73 to D76).
  5. Two tests that failed only on a busy computer measure something steadier now.
- **Tests run and results:** not written down by that session. The next one ran everything on the same files: 479 unit tests passed, 27 of 28 window tests, 5 of 6 desktop tests, 220 website tests. See the entry above for the two that failed.
- **Left open:**
  - The owner's yes for two additions to the shared contract: average and RMS values (D63), and the picture of a closed switch (D65)
  - The trial of the window in Electron on its own, and the second look at the virtual ESP32, had not finished
  - Not tried: installing the `.deb`, a full disk, a touchpad, a screen reader, the GitHub workflow
- **Next step:** the owner tries Anu (`npm run anu`) and commits. Then row A1a, the ten lab circuits as tests and examples.

## 2026-09-19 — R0: accept the roadmap ADRs, Phase 0 starts

- **Tool / who:** Claude Code (Opus), with the owner.
- **Branch:** `docs/accept-roadmap-adrs` (row R0), from `phase/0-foundations`. At the start, `main`, `phase/0-foundations` and this branch were all at `a4e221c`, so the "uncommitted on `main`" note in PROJECT_CONTEXT was out of date. It is fixed now.
- **Done:**
  1. The owner said "go" on the plan: ADRs 0004–0008 are marked **Accepted (2026-09-19)**.
  2. New [ADR 0009](../decisions/0009-vanilla-js-with-type-checks.md): stay on vanilla JS, with JSDoc + `checkJs` type checks (roadmap decision 4 had no ADR; row R0d depends on it).
  3. "Proposed" removed from [docs/README.md](../README.md), [ROADMAP.md](../planning/ROADMAP.md) (decisions table, open questions) and PROJECT_CONTEXT.
  4. PROGRESS: Phase 0 and R0 🔄, #32 ✅. CHANGELOG updated.
- **Tests run and results:** `npm test`: **220 passed**, lint 0 warnings, the docs link test passing (it covers the new ADR 0009 links). `npm run build`: clean. No test had to fail first, because only docs changed.
- **Left open:** the later questions in ROADMAP "Open questions" (hosted AI before Phase 8, which server runs our model); the "check before launch" items in ADR 0004.
- **Next step:** the owner merges the R0 PR into `phase/0-foundations`, then row R0a `chore/ci-github-actions`.

## 2026-09-18 — Audit, #32 fixes, roadmap and docs structure

- **Tool / who:** Claude Code (Opus), with the owner.
- **Branch:** `main`. A one-time exception, at the owner's request (no branch, no PR). Nothing is committed yet.
- **Done:**
  1. **Full audit** of code and docs. The finished fix plan held up, but it found 6 new bugs and dead code.
  2. **#32 on `main`:**
     - D49: sample projects' "Open" → "View in 3D"
     - D50: complete pin lists for Uno, ESP32 DevKit, Pi 4 and Blue Pill
     - D51: the ESP32 3D headers turned the right way
     - D52: the AI's comparison words
     - D53: clickable Dashboard sample cards
     - D54: made-up sample data
     - E23: unplaceable Simulator parts removed; Switch, Diode and Ground added to the palette
     - E24–E27: unused code, old comments, a service showing UI, stale docs
  3. **Research** (in [KNOWLEDGE_BASE.md](KNOWLEDGE_BASE.md)):
     - online simulators (Wokwi, Tinkercad, Falstad…)
     - backend, login, security and hosting
     - GitHub Student Pack offers
     - phone OTP costs in India (DLT)
     - the owner's `pcb-board-3d-model` skill
  4. **Plan:**
     - [ROADMAP.md](../planning/ROADMAP.md) (phases 0–8, free tier, page map, admin panel, login, AI by request, own LLM)
     - ADRs 0004–0008 (proposed)
     - phase-branch Git workflow
  5. **Docs structure** (from the owner's AI-DEV-FRAMEWORK):
     - `context/`, `planning/`, `rules/`, `tracking/`, `guides/`, `archive/`
     - AGENTS.md as the one rulebook, with CLAUDE.md and the Cursor rules pointing to it
     - this session log and PROJECT_CONTEXT
- **Tests run and results:**
  - Before #32: 213 passed.
  - After #32: **220 passed**, and the 7 new tests **failed on the old code** (proved in a copy of the last commit).
  - Lint 0 warnings, build clean.
  - Docs link test passing after every doc change.
- **Left open:**
  - the owner's browser check of #32
  - the owner's go/no-go on the plan
  - commits on `main`
  - the Uno pin list (D50) still to be checked against Arduino's official pinout
  - the known leftovers in [BUGS.md](../tracking/BUGS.md)
- **Next step:** the owner reviews [ROADMAP.md](../planning/ROADMAP.md) and the ADRs. On "go": commit on `main` (the commands were given in chat; see [PROGRESS.md](../tracking/PROGRESS.md), "Now"), then start `phase/0-foundations`.
