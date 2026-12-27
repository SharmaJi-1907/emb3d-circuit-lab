# Project context

**Where the project is right now.** Read this first in every session, and update the "Now" block at the end of every session ([AGENTS.md](../../AGENTS.md)).

## Now

| | |
|---|---|
| Updated | 2026-12-27 |
| Stage | **Anu works from end to end on Linux, and waits for the owner's review.** Circuit lab, 3D boards, code lab with a virtual Uno and Nano, debugger, Ask screen, and tools for real boards. The owner approved [ANU_PLAN.md](../planning/ANU_PLAN.md) on 2026-12-26 and asked for the whole system on 2026-12-27 |
| Version | `0.1.0` for Anu, not released. `1.0.0` in the root `package.json` is the finished website demo |
| Branch | `chore/ci-github-actions`, from `phase/0-foundations`, by the owner's choice |
| Committed | Nothing of Anu yet. R0 is merged into `phase/0-foundations` (PR #51) |
| Tests | See the newest entry in [SESSION_LOG.md](SESSION_LOG.md) |
| Last done | Virtual boards, code screen, debugger, 3D boards, Ask, real-board tools, and two independent tests with their fixes |
| Next | The owner tries Anu (`npm run anu`, [USING_ANU.md](../guides/USING_ANU.md)), reviews what is listed below, and commits. Then the rows still ⏳ in [PROGRESS.md](../tracking/PROGRESS.md) |
| For the owner to review | The contract ([ADR 0016](../decisions/0016-contract-for-code-and-boards.md)), the rule for trusting a project ([SECURITY_RULES.md](../rules/SECURITY_RULES.md)), uploading, and the download of arduino-cli |
| Not proven or not built | No real board was ever connected. Programs do not run on the virtual ESP32. Comparing the simulation with a real board is not built. There is no AI model of our own. Windows is not started. The GitHub workflow has never run |
| Blockers | To prove step 4: a real ESP32 DevKit, and an Uno or Nano to borrow. For our own model: training on Kaggle by the owner |

## The project in one paragraph

Anu is a free, offline, open-source (GPL-3.0-or-later) desktop electronics lab, built by one person with no money to spend. The build order is the owner's: (1) a circuit lab with live values, an oscilloscope and virtual 3D boards; (2) a code editor with board manager, libraries, serial monitor, debugging, flashing and drivers; (3) a small AI that runs on the user's own computer. Linux comes first, Windows after Linux works. `src/` still holds the older CircuitLab website, which is only a demo. Its 3D models are not reused: Anu's boards are built new.

## Key decisions

| Decision | Where |
|---|---|
| A desktop app instead of the website, GPL-3.0-or-later, Linux first | [ADR 0010](../decisions/0010-anu-desktop-app.md) |
| Electron, strict TypeScript and Canvas 2D, no UI framework, own navigation | [ADR 0011](../decisions/0011-electron-and-typescript.md) |
| The simulator: a changed copy of Bredbord's engine (MIT) behind our own interface, checked against ngspice | [ADR 0012](../decisions/0012-simulation-engine.md) |
| arduino-cli builds and flashes the code (from row A1b on) | [ADR 0013](../decisions/0013-arduino-cli.md) |
| A project is a folder of plain files | [ADR 0014](../decisions/0014-project-format.md) |
| The AI runs on the user's computer | [ADR 0015](../decisions/0015-local-ai.md) |
| Phase branches: features → phase branch → `main` when verified | [ADR 0008](../decisions/0008-phase-branches.md) |

## Files to look at first

- The plan: [ANU_PLAN.md](../planning/ANU_PLAN.md) · status: [PROGRESS.md](../tracking/PROGRESS.md) · rules: [AGENTS.md](../../AGENTS.md)
- How it fits together: [ARCHITECTURE.md](../planning/ARCHITECTURE.md), then the shared types in [packages/contract/src/](../../packages/contract/src/)
- Known problems: [BUGS.md](../tracking/BUGS.md)
- The last session: the newest entry in [SESSION_LOG.md](SESSION_LOG.md)
