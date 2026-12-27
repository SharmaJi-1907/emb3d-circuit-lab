# Testing strategy

How Anu and the older website demo are tested.

## The rule for every change

- `npm test` (lint, Anu's tests and the website's smoke tests) and `npm run build` pass.
- A fix or feature adds or extends a test that **fails before the change and passes after it**, and the PR shows both results.
- A refactor proves that nothing changed, with a before/after snapshot (data checksum, computed styles, public API, screen HTML).
- Before merging anything that touches tests, run `npx playwright test tests/smoke --repeat-each=4` and expect **0 unexpected**. Don't pull, switch branches or edit files while it runs: Vite reloads the page, and tests fail with "Execution context was destroyed".
- Results are reported honestly, failures included.

## Anu

```bash
npm run test:anu      # types, unit tests, window tests
npm run test:unit     # Vitest: packages/*/test and apps/*/test
npm run test:window   # Playwright: packages/ui/e2e
npm run test:desktop  # Playwright: the real desktop app, apps/desktop/e2e (needs a screen)
```

| Layer | What it proves |
|---|---|
| Types | The packages agree on the shared contract |
| Document | Commands, undo, nets and files. Hundreds of random editing sessions are undone and redone, and must give the same circuits. Random damaged files must never crash it |
| Disk | Safe saving, outside changes noticed, unsaved work kept apart |
| Simulator | Each circuit against a formula or stored ngspice values, with the limit written down first. Currents add up to zero at every net |
| Parts | Every part has pins on the grid, usable defaults and a source, and the simulator accepts it |
| Window | A person's path in a real browser: place, wire, power on, edit, undo, save, recover, keyboard only, both themes, 1366×768 |
| Virtual boards | Real compiled programs run on the virtual Uno: pins, analog input, PWM, interrupts, serial text, and stopping line by line |
| Ask | Questions and their right answers, written down before the engine. Each mistake found later is added |
| Desktop | Folders, saving, trust in projects and restarting the simulator; then the same in the real app |

- **ngspice as the referee:** its largest time step is 1/1000 of the signal's period or less, and the number is checked again at half that step. A coarse step once gave a wrong reference value.
- **Speed is measured by hand** before a release, not in the automatic tests, because shared computers are too uneven.
- **The real arduino-cli** is used when it is there; otherwise those tests are skipped and say so. `ANU_TEST_ARDUINO_DATA=<folder>` names the board packs to use, and `ANU_TEST_NETWORK=1` also tries the real download.
- **The programs the simulator tests run** (`packages/sim/test/programs`) are built once and kept. `build-debug.ts` in that folder builds the one for the debugger again; it needs `ANU_TEST_ARDUINO_DATA`.
- **A window test must not look at a blinking LED at a steady pace:** it can look each time in the same half of the blink. Use uneven or short intervals.
- A sample project from every released version stays in the tests, and must always open.

## The website demo

```bash
npm run lint          # ESLint 10 (eslint.config.js)
npm run test:smoke    # Playwright smoke tests (tests/smoke/)
npm run test:report   # open the HTML report
```

### Lint
- New mistakes (undefined names, duplicate keys, unreachable code…) are **errors**.
- The `--max-warnings` cap in `package.json` is **0**. Never raise it.
- The cross-file `window` globals are declared in [eslint.config.js](../../eslint.config.js).

### Smoke tests (Playwright, 220 tests in 16 files)
- They use the locally installed Google Chrome (`channel: 'chrome'` in [playwright.config.js](../../playwright.config.js)). The dev server on port 3000 is started, or reused if one is already running.
- A test fails on any uncaught exception or `console.error`. Known noise goes in `IGNORED_CONSOLE_ERRORS` in [tests/smoke/helpers.js](../../tests/smoke/helpers.js), tagged with its issue code. Only one is left: the Google Fonts CDN (E14).
- `knownBug('<code>')` marks a test that is **expected to fail** until its bug is fixed. None are left. When a fix makes one pass, remove the marker in the same branch. Never add one to hide a new failure.
- The files:

| File | Covers |
|---|---|
| `app.spec.js` | Screens, data, 3D first load, search, AI, Dashboard stats |
| `keyboard.spec.js` | Shortcuts, explode, view mode buttons |
| `styles.spec.js` | Computed styles of shared building blocks |
| `viewer.spec.js` | 3D Viewer layout, sizing, controls, pin details and highlight, turn speed |
| `database.spec.js` | Component Library, categories |
| `ai.spec.js` | AI chat: sending, layout, message styles, which answer is picked, reply order, safe text, code blocks |
| `simulator.spec.js` | Simulator layout, controls, multimeter, circuit logic, oscilloscope, drawing loop, drag, high-DPI, palette parts |
| `projects.spec.js` | Projects grid, new-project form, saved circuits, safe names, sample projects |
| `theme.spec.js` | Light/dark theme: both toggles, persistence, readability, no hard-coded colours in generated HTML |
| `topbar.spec.js` | Notifications drawer; search arrow keys, boards and datasheets; styling |
| `assets.spec.js` | What the page loads (manifest, favicon, no unused CDNs), no dead CSS, Three.js only for the Viewer, no leftovers, doc links |
| `viewer-models.spec.js` | 3D model pin counts, chip labels, freeing old models, passive parts, ESP32 headers |
| `background.spec.js` | Page background: one animation, theme colours, dots after a resize |
| `routing.spec.js` | Hash routing: address, links, refresh, Back/Forward |
| `boards.spec.js` | Board Explorer layout, styles, behaviour, board data, high-DPI |
| `datasheet.spec.js` | Datasheet styles, list clicks, layout fit, sections, the PDF link |

### How to write a smoke test
- **3D tests are slow:** headless Chrome draws 3D on the CPU (about 15 fps with 1 browser, about 5 with 4). The full suite takes about 5 minutes, and `--repeat-each=4` about 20.
  - Use `openViewer()` from `helpers.js`. `openApp()` does **not** wait for the 3D engine, and the engine is only downloaded once the Viewer has been opened, so **open the Viewer before calling `waitForViewer()`**.
- **Style checks use computed styles, not screenshots.** Use `styleOf()` from `helpers.js`, and check first that no inline style overrides that property.
- **Wait for conditions, not fixed times.** Use `expect.poll` or `expect(locator)` waits. Use `settle()` only to let pending timers fire.
- **3D checks use model data, not pixels.** Use `modelSize()` and `waitForStableModel()` (built on `ThreeViewer.getModelBounds()`).

## Before a phase merges into `main`

Full `npm test`, `npm run build`, the `--repeat-each=4` run with 0 unexpected, and the owner's own check of the built app. The whole list is in [REVIEW_CHECKLIST.md](REVIEW_CHECKLIST.md).
