# Anu: the plan

_Version 3, 2026-12-26. Status: **approved by the owner, being built**. What is finished is in [PROGRESS.md](../tracking/PROGRESS.md). For the owner, and for every person or AI that builds a part of it. It replaces the website plan in [ROADMAP.md](ROADMAP.md)._

**The owner's rules for building it:** Linux first, and Windows only when Linux works. Reuse what we already have, and build only what is missing. Spend nothing.

Contents: [What Anu is](#1-what-anu-is) · [Tech stack](#2-tech-stack) · [How it fits together](#3-how-it-fits-together) · [Part 1: Circuit lab](#4-part-1-circuit-lab-and-3d-boards) · [Part 2: Code lab](#5-part-2-code-lab) · [Part 3: AI](#6-part-3-our-own-ai) · [Build order](#7-build-order) · [This repository](#8-this-repository) · [Costs](#9-keeping-it-free) · [Risks](#10-biggest-risks) · [Computers and accessibility](#11-supported-computers-and-accessibility) · [Open questions](#12-open-questions)

## 1. What Anu is

A free, offline, open-source desktop application, **for Linux first** and Windows later. You draw a circuit, see it work, write the code, run it on a virtual board, then put it on the real board.

It has three parts, built in this order:

1. **Circuit lab:** draw circuits, see voltage and current live, measure with an oscilloscope, and use working 3D boards with their pins and data.
2. **Code lab:** editor, board manager, libraries, serial monitor, flashing, driver help and debugging.
3. **AI:** our own fine-tuned small model, running on the user's computer.

**First users:** engineering and diploma students in India. **Licence:** GPL-3.0-or-later. **Built by:** one developer with AI help, spending nothing.

**What makes it different:** the link between the simulation and the real board. Drawing, simulation, 3D and AI each exist in other tools. We found no free, offline, beginner-ready app for both Windows and Linux that runs your compiled program in the simulated circuit, compares the simulated values with readings from the real board using fixed rules, and names the likely fault (checked 2026-12-26). The nearest are netfault (MIT), ElectriCAD (GPL-3.0, Windows only) and WireWise (a prototype).

## 2. Tech stack

### The choice

| Part | Choice | Why |
|---|---|---|
| Window | **Electron** | Everything it needs is inside the installer. The same drawing engine on Windows and Linux |
| Language | **TypeScript** (strict), no UI framework | One language for everything we write. The computer checks that the parts fit together |
| Navigation and screens | **Our own** | No VS Code, no Theia, no docking library |
| Circuit drawing | **Canvas 2D** | Works even on computers without a good graphics driver |
| 3D | **Three.js** (WebGL) | Already used in this project |
| Live simulator | **Bredbord's engine** (MIT), behind our own interface | Won our speed test ([EXPERIMENTS.md](../tracking/EXPERIMENTS.md)) |
| Accuracy check | **ngspice**, in our tests only | A trusted simulator to compare with |
| Code editor | **CodeMirror 6** | 0.74 MB, against 4 MB for the VS Code editor (Monaco) |
| Boards, libraries, building, uploading | **arduino-cli** | One 37 MB file, no Python, works offline |
| Search | **SQLite** text search | Offline and exact |
| AI | **llama.cpp** | About 24 to 30 MB; runs on an ordinary processor |

### Why Electron, when size matters

| Option | Download | What the user must install | 3D on Linux | Our tested engines |
|---|---|---|---|---|
| **Electron** | About 120 to 150 MB | **Nothing** | Good | Run as they are |
| Tauri | About 1 MB | On Linux, the system's web component | Weak: may silently fall back to slow drawing | Run |
| Qt (C++) | Not measured | Nothing, if packed inside | Not tested | **Rewrite everything** |
| Native Rust | About 5 MB | Nothing | Not proven | **Rewrite everything** |

- Tauri looks tiny because it borrows the computer's own browser part. That is a hidden dependency, and it differs between computers.
- In the tests we found, Tauri did **not** save memory: 142 MB against 143 MB on Windows, and it used more on a drawing-heavy screen (tested on a Mac).
- Qt was rejected earlier partly because its 3D part is GPL. Anu is now GPL too, so that reason is gone. The rewrite still rules it out.
- **The window is not the big download. The compilers are.** One ESP32 needs over 500 MB of tools, whichever window we choose.
- The simulator, flashing and AI run outside the window, so the window can be replaced later without rewriting them.

### What changed from draft 1

**PlatformIO is out and arduino-cli is in.** We tested it on 2026-12-26 with the network switched off:

| Need | Result |
|---|---|
| Build for a Nano offline | Works |
| Errors our app can read (file, line, message) | Works. PlatformIO's build command has no such output |
| Use a library from any folder without copying it in | Works |
| Python needed | No. PlatformIO needs it |
| Permission question about its online library registry | PlatformIO's terms are unclear and it has blocked users for days. This route avoids it |

What we lose: projects made for ESP-IDF or STM32Cube. PlatformIO can return later as an optional extra.

### Size plan: small base, optional packs

| Download | Linux | Windows | When |
|---|---|---|---|
| Anu itself | Limit: 200 MB (the trial was 100 MB) | Limit: 200 MB | Always |
| Arduino pack (Uno, Nano, Mega) | 48 MB | 64 MB | First Arduino project |
| ESP32 pack, **one chip only** | 527 MB | 582 MB | First ESP32 project |
| ESP32, everything | 2,200 MB | 2,403 MB | Never by default |
| ESP8266 pack | 114 MB | 122 MB | If wanted |
| Pico pack | 454 MB | 476 MB | If wanted |
| AI model | About 400 MB | About 400 MB | If wanted |

The one-chip ESP32 numbers are added up from Espressif's own package list for version 4.0.0 (core, compiler, chip libraries, upload tool). Installing only those parts still has to be tested. The newer C3 chip needs a larger compiler: about 1,040 MB on Linux and 1,162 MB on Windows. Every size is shown before downloading, and unpacked tools take several times more space.

## 3. How it fits together

```
 WINDOW (ours)                MAIN PROCESS (thin)     HELPERS (one process each)
 circuit, 3D, code,     <->   windows, files,    <->  simulator + virtual boards
 AI screens                   starts and restarts     build and upload (arduino-cli)
 one document + undo          the helpers             USB, serial, connection doctor
                                                      search + AI (no internet)
```

If a helper crashes, the window stays open and starts it again. The exception is flashing: it is never stopped or restarted automatically.

### Security and updates

- The window is sandboxed. It cannot read files, start programs or open the internet; it can only ask the main process, and it never sees a real folder path.
- No part of Anu listens on a network port.
- Before the first build of a project somebody else made, Anu asks whether you trust it, because building runs tools on your computer.
- Updates are never silent. Anu shows that a new version exists; downloads are signed.

### Navigation

- One row of large icons with labels on top: **Circuit · 3D Boards · Code · Debug · AI**. A screen appears only when it works.
- All screens show the **same project**. Click a pin in 3D and it is also marked in the circuit and in the code.
- `Ctrl+K` finds any command, part or board. Undo works everywhere.
- The smallest supported screen is 1366×768.

### Rules that let it grow

1. **One way to change a project:** a named command. Buttons, shortcuts, tests and the AI all use the same ones, so undo always works.
2. **Every part, pin and wire has a permanent ID.**
3. **Parts and boards are data, not code.** A new board is a new folder.
4. **Every borrowed engine sits behind our own interface,** so we can replace it.
5. **A project is a normal folder** of readable files with a format version. Old projects must always open. What a newer Anu added is kept, not deleted ([ADR 0014](../decisions/0014-project-format.md)).
6. **Every pin and value has a source,** and a test checks this. The website had wrong ESP32 pins; that must not happen again.

### Speed limits

Timed by hand before each release, because shared test computers are too uneven. The automatic tests check counted work instead.

| What | Limit |
|---|---|
| Start on mains power | 3 s |
| Memory when idle | 600 MB |
| Longest pause in the window | 50 ms |
| 3D frame on the owner's laptop | 8 ms target, 16.7 ms at most |
| 100 LEDs, 10 transistors and one Nano | 0.5 s of work per simulated second |
| Fast switching (PWM) | Live up to about 5 kHz. Above that Anu says it cannot keep up |

The promise is that **the window never freezes**, not that every circuit runs in real time.

## 4. Part 1: Circuit lab and 3D boards

### Circuit lab

- Draw on a free canvas. Move, rotate, copy, delete, undo.
- See the same circuit on a **3D breadboard**, beside the drawing or alone ([ADR 0017](../decisions/0017-3d-bench-parts-and-languages.md)). Perfboard comes later.
- **Switch the power on and watch:** wires coloured by voltage, moving current, LEDs that glow by their real current.
- Two-channel **oscilloscope**, multimeter and signal generator. Click a wire to measure it.
- Change a value while it runs.
- Warnings in plain words: short circuit, LED without a resistor, LED backwards, part too hot, no ground.
- 142 parts since 2026-12-27: the basic parts, logic chips, sensors, displays, motors, drivers and boards. Each has a symbol, a 3D model, a pin table and data-sheet facts with their sources.

### Working 3D boards, built new

The website's 3D models are not reused. For each board we make one folder:

| Piece | What it holds |
|---|---|
| Pins | Number, name, functions, voltage, limits, position, and the source of each |
| 3D model | Made by our own code from real measurements, so pins are always in the right place |
| Facts | Chip, memory, voltages, warnings (for example "this ESP32 pin only works as an input") |
| Datasheet | A link to the maker's page, plus our own table of values. Most makers do not allow us to ship their PDF |
| Virtual chip | What makes the board work |

**"Working" means:** the program really runs on the virtual chip, the board's LED lights, and clicking a pin shows its live voltage. The 2D and 3D views use the same data. Building is easiest in 2D, so 3D starts as a view with simple edits: move a part, add a wire, delete.

| Board | Virtual chip | State |
|---|---|---|
| Uno, Nano | In Bredbord's engine | **Tested:** it ran our compiled programs correctly |
| ESP32 family | Espressif's own emulator (web version, 7.4 MB) | **Tested on Linux:** the classic ESP32 with our own programs, the S3 with blink only, the C3 with Espressif's demos. Slow when `loop()` never waits. Its source is closed, so we ask Espressif before shipping it. Backup: esp32sim (MIT) |
| Pico | rp2040-wasm, with the chip's own boot ROM (a small part of it is GPL version 2) | **Works in the app** with MicroPython; C++ programs in tests |
| Mega | In Bredbord's engine, with our additions | **Works in the app** |
| ESP32, second way | esp32sim (MIT) | **Works in the app** with MicroPython only |
| STM32 | Renode, as an optional pack | Later |
| ESP8266 | None found | Real board only |

A board without a virtual chip is still shown, clearly labelled "information only".

## 5. Part 2: Code lab

| Feature | How |
|---|---|
| Code editor | Arduino C++, C, C++, assembly and MicroPython. Rust is planned |
| Board manager | Install and remove packs, with sizes shown |
| Libraries | Search the Arduino list, or point to any folder without importing |
| Pins from the circuit | Anu writes one small `pins.h` file and never rewrites the user's code |
| Serial monitor and plotter | The same for a virtual and a real board |
| Flashing | Build and upload are separate steps, so we know which one failed. The chip is identified first |
| Debugging, virtual Uno | Stop on a line, step, see variables, with the circuit paused too |
| Debugging, real board | ESP32-S3 and C3 need only the USB cable. A classic ESP32 needs an extra adapter, so it comes later |

### Drivers and the connection doctor

We cannot pack makers' drivers inside Anu: FTDI's licence forbids it, and we found no permission from the others. Windows Update already has the common ones. Instead, Anu **finds the problem and guides the fix**. It checks in this order: cable, driver or permission, port already in use, chip not answering, wrong board chosen, wiring on special pins.

The order matters: in 53 solved upload problems we read, wiring and faulty boards caused 20, and drivers and permissions caused 9.

## 6. Part 3: Our own AI

Two layers, because facts and language are different jobs.

| Layer | Job | Needs a model? |
|---|---|---|
| 1. Data | Exact pins, values, calculations, circuit checks, common errors. Shows its source, or says "I don't have data on this" | No |
| 2. Our fine-tuned model | Explains the found facts, circuit warnings and compiler errors in simple words | Yes |

- **Why not train the facts in:** studies found that search beats training for adding facts, and that models trained on new facts invent more. Fine-tuning does help with explaining: in one study of a 4B model, correct explanations of compiler errors rose from 74% to 89%. That study used 40,000 examples, so expect a smaller gain from ours.
- **Training:** about 1,000 or more question-and-answer examples that we write and check. We train on **Kaggle's free GPUs** (about 30 hours a week), because the owner's laptop has no suitable GPU. The finished model then runs **fully on the user's computer**.
- **Starting models to compare:** OCC-RAG-0.6B (MIT, about 400 MB) for 8 GB computers, and a 2B model (Apache-2.0, about 1.3 GB) for 16 GB.
- **Never:** internet access, flashing, changing files, or writing complete firmware. In one test (5 ESP32 tasks, 3 tries each), a 2B model passed none of the 15 tries, and 4B and 9B models passed 2. Checked templates create starter code instead.
- **We ship our model only if it beats the untrained one** on our own test questions.

The data from parts 1 and 2 becomes the AI's data. That is why the AI is last.

## 7. Build order

A step ends when its checks pass, not on a date. Each step is released, so people can use it early.

### Step 0: Checks and the skeleton

| Check | Pass | Result |
|---|---|---|
| **A. Simulator:** a coil and a P-channel MOSFET in Bredbord's engine, using our own circuit data | The motor circuit is within 3% of ngspice | **Passed:** within 0.01%. Known limits are in [EXPERIMENTS.md](../tracking/EXPERIMENTS.md) |
| **B. Window:** Electron with a circuit and a 3D board on Ubuntu | Inside the size, memory and speed limits above | **Passed** on the owner's laptop: installer 100 MB, start 0.6 to 2.0 s, 395 MB when idle, 3D at 60 pictures a second ([EXPERIMENTS.md](../tracking/EXPERIMENTS.md)) |
| **C. Virtual ESP32:** a compiled blink program lights an LED in our circuit | The LED blinks at the right speed | **Partly passed** with Espressif's emulator: timing, serial text, buttons, analog input and PWM are right. A program whose `loop()` never waits runs 5 to 12 times slower than a real board. Not yet joined to our circuit |
| **D. One-chip ESP32 pack:** our own trimmed index, so that only one chip's tools are installed | Blink builds, and the pack is close to 527 MB | **Passed:** 527 MB to download, 1.5 GB on the disk, and it builds offline. An S3 adds 83 MB |

Then the skeleton: battery, resistor and LED, undo, saving, and a Linux installer.

### Steps 1 to 5

| Step | What | Done when | Release |
|---|---|---|---|
| 1 | Circuit lab, plus a plain editor that builds and runs a sketch on the virtual Uno | Ten college lab circuits match ngspice or a formula (list and tolerances below) | 0.1 |
| 2 | 3D boards: Uno, Nano and the common ESP32 DevKit (ESP32-WROOM-32) | Every pin is checked against its source, and a program runs on each board that has a virtual chip | 0.2 |
| 3 | Code lab: editor, board manager, libraries, serial monitor | A beginner builds and runs blink with one button | 0.3 |
| 4 | Real boards: flashing, doctor, debugging, and **comparing the simulation with the real board** | The same sketch runs on a virtual and a real board. For six faults we make on purpose, Anu names the right one, or says "I cannot tell these apart" | 0.4 |
| 5 | AI: data layer, then our model | The test questions are written first. Every answer shows a source. If our model does not beat the untrained one, 0.5 ships with the data layer only | 0.5 |
| 6 | Windows | Every check above passes on a Windows computer | 0.6 |

**Version 1.0:** five students finish the whole path without help.

**The ten circuits for step 1.** Within 1% for resistors, 2% for timing and gain, 3% for circuits with diodes, transistors or coils, unless a row says otherwise.

1. Voltage divider. 2. LED with a resistor. 3. RC charging. 4. RL current rise. 5. Half-wave rectifier with a smoothing capacitor. 6. Zener regulator. 7. Transistor as a switch. 8. Op-amp amplifier (gain of 11). 9. 555 blinker, compared with the formula that includes the discharge pin's voltage. 10. MOSFET driving a motor coil with a diode.

**The six faults for step 4:** a wire missing, a wrong resistor value, an LED backwards, a missing ground between boards, a wrong pin in the code, and a supply that is too weak.

### How AIs build it together

1. One AI writes the shared contract (messages and data types). The owner approves it.
2. One AI writes until the contract and the file format are ready. Then at most **three write at once**, each in its own folders: simulator, window, hardware. A separate AI tests what they made.
3. Every change is small and comes with a test that failed before it.
4. The owner always reviews the file format, flashing, security and the contract.

## 8. This repository

Anu is built here, in the same Git repository, with the same rules: the owner runs every Git command, and each phase has its own branch.

```
apps/desktop/        Electron
packages/
  contract/          messages and data types everyone shares
  document/          circuit, commands, undo, saving
  sim/               simulator and virtual boards
  parts/  boards/    data, each value with its source
  devices/  build/   USB, serial, doctor, arduino-cli
  search/  ai/       offline answers
  ui/                our window, navigation and screens
src/                 the old website demo: kept working, no new features
```

The decisions behind this are ADRs [0010](../decisions/0010-anu-desktop-app.md) to [0015](../decisions/0015-local-ai.md).

## 9. Keeping it free

| Need | Free answer | Limit |
|---|---|---|
| Building and testing on Windows and Linux | GitHub, for public projects | Cannot test real boards |
| Downloads | GitHub Releases | 2 GB per file |
| Board packs | Downloaded from their makers | Needs internet once |
| AI training | Kaggle | About 30 GPU hours a week |
| Windows trust warning | Microsoft Store, free for individuals | A direct download shows a warning at first |
| Real boards | The owner's ESP boards | An Uno or Nano has to be borrowed |

## 10. Biggest risks

| Risk | What we do |
|---|---|
| Too much work for one person | One step at a time, each one released. "Later" stays later |
| Electron feels heavy | Limits checked in step 0 and before every release |
| Bredbord's engine is only weeks old | Our own copy, our own tests, our own interface |
| Espressif says no to shipping its emulator | The app downloads it from Espressif, or we use esp32sim |
| Results that look right but are wrong | ngspice comparison and a source on every value |
| The small AI gives wrong advice | Facts come from data; the model only explains them |
| The laptop has 13 GB free | One-chip packs; heavy work on GitHub |

**Not doing:** a PCB editor, writing permanent chip settings, or shipping makers' drivers and PDFs.

### What we borrow

| Part | Licence | How it is joined |
|---|---|---|
| Electron | MIT | The window. Packed inside |
| Bredbord's engine | MIT | A copy in `packages/sim/vendor`, with our changes listed there |
| avr8js | MIT | Runs Uno and Nano programs. Used by the engine |
| Three.js, CodeMirror | MIT | Packed inside |
| arduino-cli | GPL-3.0 | A separate program that Anu starts |
| Board tools (compilers, cores) | Each its own | Downloaded from their makers by the user |
| ngspice | BSD and others | In our tests only |
| esp32sim, or Espressif's emulator | MIT, or closed | Not decided. The closed one is not packed without written permission |

Not used: code from BetterSPICE, whose licence adds limits that clash with ours.

## 11. Supported computers and accessibility

- **First target:** Ubuntu 24.04 or newer, 64-bit Intel or AMD, 8 GB of memory, 1366×768. The installer is a `.deb`; an AppImage comes second.
- **Everything works from the keyboard.** Meaning is never shown by colour alone. The circuit can also be read as a plain list of parts and connections.
- The tools folder has only plain letters in its path, because some compilers fail on other letters or spaces.

## 12. Open questions

1. ~~Which ESP boards exactly?~~ Answered by the owner on 2026-12-27: start with the most common one, the ESP32 DevKit with an ESP32-WROOM-32. Other models are added later.
2. Later, for step 6: is there a Windows computer to test on, even a friend's?
3. Can an Uno or Nano be borrowed for step 4?

## Where the facts come from

The research of 2026-12-26: 15 reports and 4 checking reports, kept by the owner outside this repository, plus the trials in [EXPERIMENTS.md](../tracking/EXPERIMENTS.md). Most of the research was read, not run. Items marked "to test" are not proven.
