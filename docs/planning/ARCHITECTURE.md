# Architecture

Two things live in this repository: **Anu**, the desktop app, and the older **CircuitLab** website demo in `src/`.

## Anu

```
WINDOW (packages/ui)          MAIN PROCESS (apps/desktop/src)      SIMULATOR PROCESS (packages/sim)
sandboxed, no Node      <->   main.ts     window, dialogs     ->   starts, pings and restarts it
draws, edits, asks            projects.ts folders and tickets
      ^                       helper.ts   keeps the simulator alive            ^
      |                                                                        |
      +------------ a direct message port for live data -----------------------+
```

| Package | Job | May import |
|---|---|---|
| `packages/contract` | Types for circuits, parts, simulator messages and the host | Nothing |
| `packages/parts` | Part definitions as data | `contract`, `boards` |
| `packages/document` | The project: `Doc` (commands and undo), nets, file format. `@anu/document/disk` does the safe saving and is for the main process only | `contract` |
| `packages/sim` | `serve()`: runs a netlist and sends frames. The only one that touches `vendor/bredbord` | `contract`, `parts`, `boards` |
| `packages/boards` | Boards as data: pins, facts and the shape of the 3D model | `contract` |
| `packages/search` | Exact answers from Anu's own data, each with its source. No model and no internet | `contract`, `parts`, `boards` |
| `packages/build` | Starts arduino-cli: building, board packs, libraries. Main process only | `contract`, `document` |
| `packages/devices` | Ports, serial monitor, uploading, connection doctor. Main process only | `contract`, `build` |
| `packages/ui` | The window. Talks to the computer only through `Host` | `contract`, `document`, `parts`, `boards`, `search` |
| `apps/desktop` | Electron: main process, preload script, trust in projects, the simulator's process, installers. Its build collects the licences of all bundled packages, and stops at one it does not know | All of them |

How a change travels:

1. A click becomes a **command** (`doc.run(name, command)`). The document works out what changes, and remembers the item before and after for undo.
2. `netsOf()` finds which pins are joined and makes a **netlist** with a new `rev` number.
3. The window sends it to the simulator, which keeps the voltages on capacitors and goes on.
4. The simulator sends **frames** about 60 times a second: volts per net, amps per pin, glow, warnings and the scope. At most two wait to be drawn; the rest are dropped, so nothing piles up.
5. The window ignores a frame about an older `rev`.

Files: [ADR 0014](../decisions/0014-project-format.md). Safety: [SECURITY_RULES.md](../rules/SECURITY_RULES.md).

| You're adding… | Put it in |
|---|---|
| A part | Data in `packages/parts/src`, and its behaviour in `packages/sim/src` |
| A board | A folder in `packages/boards/src` that exports `board` and `notes`, and a line in its `index.ts`. The 3D model is built from this data |
| Something the user can do to a circuit | A command in `packages/document/src/edits.ts` |
| A screen | A folder in `packages/ui/src` (`circuit`, `boards`, `code`, `ask`), and an entry in the navigation list in `index.ts` |
| Something only the computer can do | `Host` in the contract, then `apps/desktop` |

# The website demo

## Folder map

```
emmb3d/
├── index.html                 Page markup — all 9 screens. Vite entry, stays at root.
├── public/                    Copied to dist/ unchanged, served from "/": favicon.svg, manifest.json
├── src/
│   ├── main.js                Entry point: imports styles, engines, then the app
│   ├── app/                   App shell
│   │   ├── app.js             Startup and the window.CircuitApp API (ADR 0003); imports every screen
│   │   ├── router.js          Screen switching, sidebar, #screen address (D9); screens register here
│   │   ├── state.js           App state shared by every screen
│   │   └── pin-types.js       Colour, label and icon per pin type
│   ├── views/                 One file per screen; each registers itself with the router
│   │   ├── dashboard.view.js, library.view.js, viewer.view.js, simulator.view.js
│   │   └── boards.view.js, datasheet.view.js, ai.view.js, projects.view.js
│   ├── engines/
│   │   ├── three-viewer/
│   │   │   ├── index.js       3D scene, camera, orbit, pin picking, loading models
│   │   │   └── models/        Model builders, given a `kit` by index.js: chips.js, boards.js, passives.js
│   │   ├── simulator/
│   │   │   └── index.js       Breadboard canvas, parts, wires, DC solver (nodal analysis), oscilloscope
│   │   └── background/
│   │       └── circuit-bg.js  Animated circuit background
│   ├── ui/                    Page-wide UI: toast.js, search.js, shortcuts.js, notifications.js, theme.js, topbar.js
│   ├── data/
│   │   ├── index.js           Joins the parts below into window.CircuitLabData (ADR 0003)
│   │   ├── components.js      Parts: specs and pinouts
│   │   ├── boards.js          Development boards: pin positions
│   │   ├── datasheets.js      Datasheet sections
│   │   ├── projects.js        Sample projects
│   │   └── ai-responses.js    Stored AI answers
│   ├── services/              ai.js (answer matching), my-projects.js (localStorage)
│   ├── utils/                 html.js (escapeHtml), markdown.js (AI replies), canvas.js (roundRect), css.js (a design token as a real colour, for canvases)
│   ├── styles/
│   │   ├── base/
│   │   │   ├── tokens.css     Design tokens (dark default) and the light theme (C5)
│   │   │   ├── reset.css      Reset and base element styles
│   │   │   └── animations.css Shared keyframes
│   │   ├── layout/
│   │   │   ├── shell.css      App shell, background canvas, main content area
│   │   │   ├── sidebar.css    Sidebar navigation
│   │   │   ├── header.css     Top header, global search box, header buttons
│   │   │   └── views.css      Screen panels (.view): showing and hiding
│   │   ├── components/
│   │   │   ├── buttons.css, badges.css, toggle.css, toast.css, tooltip.css, search-modal.css
│   │   │   ├── panels.css     Shared cards, panels, titles, keyboard keys, sidebar/top-bar buttons (F2, C5)
│   │   │   └── notifications.css  Notifications drawer, unread dot, selected search result (C6, D14)
│   │   └── views/             One file per screen, with its narrow-window rules
│   │       ├── dashboard.css, library.css, viewer.css
│   │       ├── simulator.css  Circuit Simulator layout, toolbar, palette, board, instruments (F3)
│   │       ├── boards.css     Board Explorer layout, tabs, filters, specs, pin list (F4)
│   │       ├── datasheet.css  Datasheet sidebar, search box, list, section bar, layout fit (F5)
│   │       ├── ai.css         AI screen layout, chat box, chips row, input row (F8)
│   │       └── projects.css   Projects screen: cards, the new-project form, your own cards (C4)
├── eslint.config.js           Lint rules, allowed globals, ignored folders
├── playwright.config.js       Test runner config (local Chrome, starts the dev server)
├── tests/
│   └── smoke/                 Playwright browser tests
│       ├── app.spec.js        Every screen, data, 3D first load, search, AI chat, Dashboard stats
│       ├── keyboard.spec.js   Every keyboard shortcut, plus the 3D explode fix (D13)
│       ├── styles.spec.js     Computed styles of the shared building blocks (F2)
│       ├── viewer.spec.js     3D Viewer layout: canvas sizing, sidebar, pin table/detail, tooltip, controls
│       ├── database.spec.js   Database screen (Component Library): cards, filter, sort, compare, View 3D
│       ├── boards.spec.js     Board Explorer layout, board size, styles, behaviour and board data
│       ├── datasheet.spec.js  Datasheet sidebar and section-bar styles, list clicks, layout fit (F5)
│       ├── projects.spec.js   Projects screen: grid, the new-project form, saving and deleting (C4)
│       ├── theme.spec.js      Light/dark theme: both toggles, persistence, readability (C5)
│       ├── topbar.spec.js     Notifications drawer, the search pop-up's arrow keys, New Project and Share (C6, D14, C9)
│       ├── routing.spec.js    Hash routing: address, links, refresh, Back/Forward (D9)
│       ├── background.spec.js  Animated background: one animation, theme colours, dots after a resize (D4, D28, D29)
│       ├── assets.spec.js     What the page loads: manifest, favicon, no GSAP/FontAwesome, dead CSS, Three.js offline (E2–E14, E7)
│       ├── viewer-models.spec.js  3D models: pin counts per part, chip labels, freeing old models, passive parts (D8, D11, D16, #23b)
│       ├── simulator.spec.js  Simulator: layout and board size, palette, toolbar, status bar, multimeter, circuit logic, oscilloscope, drawing loop
│       ├── ai.spec.js         AI chat: Send/Enter/chips, welcome message, chat scrolling, message styles, answer matching, safe text, code blocks
│       └── helpers.js         Error collector, known-noise list, knownBug(), styleOf(), navigation and 3D-model helpers
├── AGENTS.md                  Rules for every AI tool and helper (CLAUDE.md and .cursor/rules/ load it)
├── CONTRIBUTING.md, SECURITY.md, CHANGELOG.md, README.md
└── docs/                      Documentation (index: docs/README.md)
    ├── context/               The project's memory: PROJECT_CONTEXT, SESSION_LOG, RESUME_PROMPT, KNOWLEDGE_BASE, OBSERVATIONS
    ├── planning/              ROADMAP, ARCHITECTURE (this file), RISK_REGISTER
    ├── decisions/             ADRs
    ├── tracking/              PROGRESS, BUGS, EXPERIMENTS
    ├── rules/                 CODING_STANDARDS, TESTING_STRATEGY, SECURITY_RULES, REVIEW_CHECKLIST
    ├── guides/                GIT_WORKFLOW, LEARNING_GUIDE
    ├── archive/               FIX_PLAN (finished)
    └── images/
```

The big files are all split now: `data.js` in #27a, `main.css` in #27b, `app.js` and the 3D model builders in #27c. Empty placeholder folders (`src/assets/`, `scripts/`, `tests/unit/`) were removed in #31 (E21); add one back when something real goes in it.

## Load order

`index.html` → `src/main.js` imports, in order:

1. **Styles, in cascade order** (a later file wins over an earlier one when selectors tie, so the order in `src/main.js` matters): `base/` tokens, reset, `layout/`, the shared `components/`, `views/` dashboard, library and viewer, `base/animations.css`, `components/search-modal.css`, `components/panels.css` and `notifications.css`, then `views/` simulator, boards, datasheet, ai and projects. Split out of `main.css` in #27b with every computed style checked identical.
2. `engines/background/circuit-bg.js`
3. `data/index.js` → `window.CircuitLabData`. It imports the five data modules itself, and must come before the files that read the global (the simulator and the app).
4. `engines/simulator/index.js` → `window.CircuitSimulator`
5. `app/app.js` → `window.CircuitApp`, starts on `DOMContentLoaded`. It imports the router, `ui/`, `services/` and every `views/*.view.js`; each screen registers what runs when it opens, so the router imports no screen (no import cycle).

The smoke test "component data is loaded" fails if `data/index.js` is ever dropped from this list again (bug A1, fixed in branch #3).

`engines/three-viewer/index.js` → `window.ThreeViewer` is **not** in that list: `views/viewer.view.js` loads it with a dynamic `import()` the first time the 3D Viewer opens, so the 550 kB of Three.js is a separate file that the other screens never download (E18, #31). Everything that uses the engine checks `window.ThreeViewer?.isReady()` first.

Three.js comes from npm (`three`, pinned), so Vite bundles it and the 3D Viewer works offline (E7, #24). Nothing reads `window.THREE` any more. GSAP and FontAwesome were removed in #25 (E10).

The cross-file globals are declared for ESLint in [eslint.config.js](../../eslint.config.js). Only `app/app.js` reads them by bare name.

## Dependency rules (target)

Arrows mean "may import from". Nothing may import upward.

```
main.js
  └─▶ app/
        └─▶ views/
              ├─▶ engines/   ─▶ utils/
              ├─▶ ui/        ─▶ views/, utils/
              ├─▶ services/  ─▶ data/, utils/
              └─▶ data/
```

- **engines/** know nothing about screens or the DOM outside the canvas they're given.
- **views/** own one `<section class="view">` each and wire its buttons.
- **data/** is plain data only — no DOM, no side effects. The one exception is `data/index.js`, which sets `window.CircuitLabData` ([ADR 0003](../decisions/0003-es-modules.md)).
- **utils/** import nothing from the project.
- **ui/ → views/:** the keyboard shortcuts (`ui/shortcuts.js`) and the top bar (`ui/topbar.js`) call screen functions, such as the Viewer's view mode or New Project.
- **views/** and **ui/** may also import the shared `app/router.js` and `app/state.js`.

## Where does new code go?

| You're adding… | Put it in |
|---|---|
| A new screen | `src/views/<name>.view.js` + `src/styles/views/<name>.css` |
| A new 3D part model | `src/engines/three-viewer/models/` |
| A new simulator part | `src/engines/simulator/` |
| A popup, toast or other reusable widget | `src/ui/` |
| New components, boards or datasheets | `src/data/` |
| Something that talks to storage or an API | `src/services/` |
| A small pure helper function | `src/utils/` |
| A favicon, manifest or robots.txt | `public/` |
| An image or font used by CSS/JS | a new `src/assets/` folder |
