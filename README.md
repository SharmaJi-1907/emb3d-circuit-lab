# Anu

A free, offline electronics lab for your computer. Draw a circuit, switch it on, and watch the voltages and currents live. Write the code for an Arduino, run it on a virtual board in your circuit, then put it on a real one.

> **Status:** being built, not released yet. Linux first; Windows later. The plan is in [docs/planning/ANU_PLAN.md](docs/planning/ANU_PLAN.md).

## Quick start

```bash
nvm use           # Node 22.12 or newer
npm install
npm run anu       # build and start Anu
```

| Command | What it does |
|---|---|
| `npm run anu` | Build and start Anu |
| `npm run anu:browser` | Anu's window in a browser, for development (port 3100) |
| `npm run anu:package` | Make the Linux installers in `apps/desktop/release/` |
| `npm test` | Everything: lint, types, unit tests and browser tests (use before every commit) |
| `npm run test:anu` | Only Anu's tests |

The browser tests use the Google Chrome installed on your machine.

New here? Read [Using Anu](docs/guides/USING_ANU.md): your first circuit and your first program in a few minutes.

## How Anu is put together

```
├── apps/desktop/        Electron: the window's frame, files, and the simulator's process
├── packages/
│   ├── contract/        Messages and data types that everyone shares
│   ├── document/        The project: circuit, commands, undo, nets, files
│   ├── parts/           Every part as data, each with its source
│   ├── boards/          Uno, Nano and ESP32 DevKit as data: pins, facts, 3D shape
│   ├── sim/             The live simulator, with a virtual Uno and Nano
│   ├── build/           Building code with arduino-cli
│   ├── devices/         Real boards: ports, serial monitor, upload, connection check
│   ├── search/          Exact answers from Anu's own data, for the Ask screen
│   └── ui/              The window: circuit, 3D boards, code, ask
├── src/                 CircuitLab, the older website demo
└── docs/                All documentation
```

Details: [docs/planning/ARCHITECTURE.md](docs/planning/ARCHITECTURE.md)

## The older website demo

CircuitLab is the browser demo this project started with. It still works, but gets no new features.

| Command | What it does |
|---|---|
| `npm run dev` | Start it at http://localhost:3000 |
| `npm run build` | Build it into `dist/` |
| `npm run test:smoke` | Run its browser tests |

## Documentation

- [docs/README.md](docs/README.md): the index of every doc
- [docs/context/PROJECT_CONTEXT.md](docs/context/PROJECT_CONTEXT.md): where the project is right now
- [docs/planning/ANU_PLAN.md](docs/planning/ANU_PLAN.md): the plan
- [docs/guides/LEARNING_GUIDE.md](docs/guides/LEARNING_GUIDE.md): how the website demo's code works, in plain English
- [CONTRIBUTING.md](CONTRIBUTING.md): how to help · [AGENTS.md](AGENTS.md): rules for AI tools · [SECURITY.md](SECURITY.md): reporting a problem
- [CHANGELOG.md](CHANGELOG.md): everything that changed

## Tech

[Electron](https://www.electronjs.org) · TypeScript · Canvas 2D · a copy of the simulation engine of [Bredbord](packages/sim/vendor/bredbord/README.md) (MIT) · [Vite](https://vitejs.dev) · [Vitest](https://vitest.dev) and [Playwright](https://playwright.dev) for tests

## Licence

[GPL-3.0-or-later](LICENSE). Parts made by others keep their own licences.
