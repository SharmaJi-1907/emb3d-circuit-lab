# Progress

Where every piece of work stands. **Update this file in the same PR as the work** ([AGENTS.md](../../AGENTS.md), "Keeping the docs current"). The rules for branches are in [GIT_WORKFLOW.md](../guides/GIT_WORKFLOW.md); what each step means and why is in [ANU_PLAN.md](../planning/ANU_PLAN.md).

Status: ⏳ not started · 🔄 in progress · ✅ merged

## Now

| | |
|---|---|
| Stage | **Steps 0 to 3 of [ANU_PLAN.md](../planning/ANU_PLAN.md) are built, and the parts of steps 4 and 5 that need no real board and no AI model.** The first version is on `main` (PR #52). The second, with the new design, is on `feat/new-design` |
| Branch | `feat/new-design`. `phase/0-foundations` is behind `main`, because PR #52 went to `main` directly |
| Next | See "Next" in [PROJECT_CONTEXT.md](../context/PROJECT_CONTEXT.md) |

## Anu (steps and their rows)

The work in [ANU_PLAN.md](../planning/ANU_PLAN.md), in order. Each step has a phase branch ([ADR 0008](../decisions/0008-phase-branches.md)), and each row is one feature branch with one PR into it.

| Step | Phase branch | Release | Status |
|---|---|---|---|
| 0 Checks and skeleton | `phase/0-foundations` | — | 🔄 |
| 1 Circuit lab | `phase/1-circuit-lab` | 0.1 | 🔄 |
| 2 3D boards | `phase/2-boards` | 0.2 | 🔄 |
| 3 Code lab | `phase/3-code-lab` | 0.3 | 🔄 |
| 4 Real boards | `phase/4-real-boards` | 0.4 | 🔄 |
| 5 AI | `phase/5-ai` | 0.5 | 🔄 |
| 6 Windows | `phase/6-windows` | 0.6 | ⏳ |

| # | What | Step | Status |
|---|---|---|---|
| A0a | Decisions (ADRs 0010–0015), plan and licence | 0 | 🔄 |
| A0b | `packages/contract` and `packages/document`: shared types, commands, undo, nets, project files, safe saving | 0 | 🔄 |
| A0c | `packages/sim`: the engine behind our own interface, checked against ngspice and formulas | 0 | 🔄 |
| A0d | `packages/parts`: part definitions as data, each with its source | 0–1 | 🔄 |
| A0e | `packages/ui`: window, navigation, circuit canvas, inspector, oscilloscope | 0–1 | 🔄 |
| A0f | `apps/desktop`: Electron, the simulator process, saving, Linux installer | 0 | 🔄 |
| A0g | CI on GitHub: lint, types, tests and the Linux installer on every PR. Written, never run | 0 | 🔄 |
| A1a | The ten lab circuits as tests and as examples | 1 | 🔄 |
| A1b | A virtual Uno with a plain editor: build a sketch and run it in the circuit | 1 | 🔄 |
| A2a | `packages/boards`: Uno, Nano and ESP32 DevKit as data, each pin with its source | 2 | 🔄 |
| A2b | The 3D Boards screen, with live pins | 2 | 🔄 |
| A2c | Arduino C++ programs on the virtual ESP32. MicroPython works since A2f | 2 | ⏳ |
| A2d | The 3D breadboard: the same circuit, placed and wired by Anu | 2 | 🔄 |
| A2e | 20 more boards, and 110 more parts with 3D models, pins and facts | 1–2 | 🔄 |
| A2f | Programs on the virtual Pico (MicroPython, C++), Mega, and ESP32 (MicroPython) | 2 | 🔄 |
| A2g | The new design, the Library and the Learn screen | 1–2 | 🔄 |
| A3a | Code screen, serial monitor, plotter, board packs and libraries | 3 | 🔄 |
| A3b | `pins.h`: names for the pins, written from the circuit | 3 | 🔄 |
| A3c | A debugger for programs on the virtual Uno and Nano | 3 | 🔄 |
| A3d | C, C++, assembly and MicroPython projects | 3 | 🔄 |
| A3e | Rust | 3 | ⏳ |
| A4b | Writing MicroPython to a board. Never tried with a real board | 4 | 🔄 |
| A4a | Ports, uploading and the connection doctor. Can only be proved with a real board | 4 | 🔄 |
| A5a | The AI's data layer and the Ask screen: exact answers with their sources, no model | 5 | 🔄 |
| A5b | Our own small model, compared with the untrained one. Needs training on Kaggle by the owner | 5 | ⏳ |

## The website roadmap (replaced)

The rows R0a to R8c of the old [ROADMAP.md](../planning/ROADMAP.md) are dropped, except R0 (merged) and the CI row, which is now A0g.

## History: the fix plan (#0–#32, finished)

Issue codes refer to [FIX_PLAN.md](../archive/FIX_PLAN.md). These branches were made from `main` and merged into it, before phase branches existed.

The order the known issues are fixed in. Issue codes refer to [FIX_PLAN.md](../archive/FIX_PLAN.md). From #5 on, the plan follows [ADR 0002](../decisions/0002-screen-markup.md).

| # | Branch | Fixes | Status |
|---|---|---|---|
| 0 | `docs/workflow-guides` | This guide, CLAUDE.md, PR template | ✅ |
| 1 | `test/smoke-tests` | Browser test: open every view, fail on any error | ✅ |
| 2 | `chore/eslint-setup` | Linter: catch mistakes before running | ✅ |
| 3 | `fix/load-component-data` | A1–A8 — stops all crashes | ✅ |
| 4 | `fix/keyboard-shortcuts` | D2, D13 | ✅ |
| 4b | `fix/viewer-first-load` | D15: 3D Viewer empty at startup | ✅ |
| 5 | `docs/screen-markup-decision` | F1 decided per screen → ADR 0002, new plan below | ✅ |
| 6 | `chore/remove-legacy-code` | E1: delete `legacy/` (old data listed in FIX_PLAN) | ✅ |
| 7 | `style/shared-panels` | F2: shared styles for panels, titles and buttons on every screen | ✅ |
| 8 | `feat/dashboard-home` | B8 (part): add the Dashboard as the home screen; keys `1–9` | ✅ |
| 9 | `fix/viewer-new-layout` | B4–B7, C1: switch the Viewer to the new layout (replaces the old #9–#11). Done **before #8**, so the canvas sizing is in place before the Viewer stops being the start screen. | ✅ |
| 10 | `fix/database-library` | C3, B8 (part), D10: show the Component Library in the Database screen | ✅ |
| 11 | `fix/ai-chat-wiring` | B1–B3, F6, F7 (AI chat layout, found here) | ✅ |
| 12 | `fix/ai-answer-matching` | D1 | ✅ |
| 12b | `feat/ai-chip-answers` | D17: the suggestion chips get real answers (write 3 answers, or change the chips); D27 (Board Explorer resize measured 1 px short, found here and blocking the merge gate) | ✅ |
| 13 | `fix/chat-html-escaping` | D6, D7 | ✅ |
| 13b | `fix/chat-lists-tables` | D18: show "- " lists and tables in AI replies | ✅ |
| 14 | `fix/simulator-layout-controls` | F3, C2, B9 (D12 moved to 14b) | ✅ |
| 14b | `fix/simulator-circuit-logic` | D12 (battery polarity, closed loop), D19 (delete keeps a wire), C7 (node count part) | ✅ |
| 14c | `fix/simulator-oscilloscope` | D21 (oscilloscope and multimeter resistance show real circuit values), C7 (ON button, V/div and T/div dials) | ✅ |
| 15 | `fix/simulator-init-once` | D3, D5, D20 (clock counts frames) | ✅ |
| 16 | `style/board-explorer` | F4 | ✅ |
| 16b | `fix/board-explorer-behaviour` | D22 (handlers added on every visit, redraw on resize), D23 (pin highlight), D25 (shared selected pin, found here) | ✅ |
| 16c | `feat/board-data` | D24: real pin data for Arduino Mega, ESP8266 (NodeMCU), Raspberry Pi Pico and STM32 Nucleo-F401RE, plus an "STM32 Blue Pill" tab | ✅ |
| 17 | `style/datasheet-sidebar` | F5: style the Datasheet sidebar and section bar, and stop the screen being cut off; E13 (flaky toast-count test, found here and blocking the merge gate) | ✅ |
| 17b | `style/ai-screen` | F8: move the AI screen's inline styles to CSS with design tokens | ✅ |
| 17c | `fix/datasheet-search-sections` | C8 (the datasheet search box is dead), D26 ("Pinout" has no data, `package` has no button) — both found in #17 | ✅ |
| 18 | `fix/projects-view` | C4; test timeout raised to 60 s, E15 logged | ✅ |
| 18b | `chore/faster-smoke-tests` | E15: stop non-3D tests waiting for the 3D engine, timeout back to 30 s (no speed win — see the corrected note) | ✅ |
| 19 | `fix/settings-theme` | C5; F10 logged | ✅ |
| 20 | `fix/topbar-panels` | C6, D14 (search ↑↓/↵) | ✅ |
| 21 | `fix/single-background` | D4; D28, D29 logged | ✅ |
| 22 | `feat/hash-routing` | D9; C9, E16 logged | ✅ |
| 22b | `docs/fix-changelog-and-guides` | CHANGELOG sections for #21, out-of-date README, LEARNING_GUIDE, ARCHITECTURE and CLAUDE.md, fix plan ticks | ✅ |
| 22c | `fix/background-theme` | D28 (background follows the theme), D29 (particles after a resize) | ✅ |
| 22d | `fix/topbar-buttons` | C9: the top bar's New Project and Share buttons; E17 (a slow 3D test timed out under load, found here and blocking the merge gate) | ✅ |
| 23 | `fix/3d-model-mapping` | D8, D11, D16 (free old models) | ✅ |
| 23b | `feat/passive-components` | Add a resistor, capacitor and LED (values from their datasheets, not the unsourced `legacy/` data), so `buildResistor`, `buildCapacitor` and `buildLED` have parts to draw (D8 follow-up, E1); D30 logged | ✅ |
| 24 | `chore/upgrade-threejs` | E7: Three.js r128 CDN → r186 from npm, works offline; E18 logged | ✅ |
| 25 | `chore/cleanup-assets` | E2–E5, E10 (GSAP and FontAwesome removed), E12 (dead CSS), E14 (font CDN errors fail tests) | ✅ |
| 25b | `chore/remove-unused-leftovers` | E16: the empty `#particle-field` div, `loadProjects()` and `state.projects` | ✅ |
| 26 | `chore/update-dependencies` | E6: `npm audit fix` and Vite 5 → 8, 0 vulnerabilities | ✅ |
| 27a | `refactor/split-data` | `data.js` → `src/data/` modules (byte-identical data); [ADR 0003](../decisions/0003-es-modules.md) | ✅ |
| 27b | `refactor/split-styles` | All of `main.css` → `base/`, `layout/`, `components/`, `views/`, same cascade order (every computed style identical) | ✅ |
| 27c | `refactor/split-app` | All of `app.js`: `utils/`, `ui/`, `services/`, state and a router; one `views/<screen>.view.js` per screen; 3D model builders → `engines/three-viewer/models/`; docs wrap-up | ✅ |
| 28 | `fix/remaining-issues` | D30 (ICs filed as passive), D29 follow-up (time-based background speed), E11 (last 7 lint warnings, cap 0), E19 (fonts loaded twice). F9, F10 and E18 left open | ✅ |
| 29 | `style/simulator-inline-colours` | F10: the Simulator dials and multimeter move from inline colours to CSS tokens | ✅ |
| 30 | `fix/final-cleanup` | F9 (Datasheet inline colours to tokens), E9 closed, final pass over every doc | ✅ |
| 31 | `fix/final-remaining-issues` | The last branch: D31–D48 (unsafe toast, Viewer controls and pin highlight, canvas sizes, datasheet mismatch, search, AI order, drag, high-DPI, saved circuits, PDF link…), E18 (Three.js loaded only for the Viewer), E20–E22 (dead code, empty folders, doc links), F11, F12 (light theme and design tokens) | ✅ |
| 32 | _(on `main`, no PR, by request)_ | Audit pass: D49–D54 (sample projects, board pin data, ESP32 headers, AI comparison words, Dashboard cards, sample data), E23–E27 (unplaceable Simulator parts, unused code, old comments, a service showing a message, stale docs) | ✅ committed on `main` |

Status: ⏳ not started · 🔄 in progress · ✅ merged

Every issue in [FIX_PLAN.md](../archive/FIX_PLAN.md) is fixed. #32 was a one-time exception: the owner asked for it to be done on `main` with no branch or PR. It is committed on `main` after the owner's check. Everything after it goes back to one branch per change, through a PR.

