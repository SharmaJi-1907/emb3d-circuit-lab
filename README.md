<div align="center">

<img src="docs/images/banner.png" alt="Anu, the free electronics lab for your computer. Draw a circuit, see it on a 3D breadboard, program it and run it." width="100%">

<br>

[![CI](https://github.com/SharmaJi-1907/emb3d-circuit-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/SharmaJi-1907/emb3d-circuit-lab/actions/workflows/ci.yml)
[![Licence: GPL-3.0-or-later](docs/images/badges/licence.svg)](LICENSE)
![Platform: Linux](docs/images/badges/platform.svg)
![TypeScript: strict](docs/images/badges/typescript.svg)
[![Contributions welcome](docs/images/badges/contributions.svg)](CONTRIBUTING.md)

**[Get started](#get-started)** · **[User guide](docs/guides/USING_ANU.md)** · **[Architecture](docs/ARCHITECTURE.md)** · **[Roadmap](docs/ROADMAP.md)** · **[Contribute](CONTRIBUTING.md)**

</div>

## What is Anu?

Anu is a free, open-source desktop app for learning and building electronics. Draw a circuit, see the same circuit on a 3D breadboard, write its program, and watch everything run: voltages, currents, lights, displays and motors.

It works offline, needs no account, and sends nothing anywhere.

<p align="center">
  <img src="docs/images/running-light.webp" alt="A running light: an Arduino Uno and a shift register switch eight LEDs one after the other, in the schematic and on the 3D breadboard at the same time" width="100%">
</p>

## Features

| Feature | What it does |
|---|---|
| **Live circuit simulation** | Voltages, currents, an oscilloscope, and warnings in plain words before a part would burn out |
| **3D breadboard** | Anu places the parts and the wires by itself. The breadboard always has the same wiring as the schematic |
| **142 parts** | Logic chips, timers, op-amps, regulators, transistors, sensors, displays, motors and more, with 3D models. The number includes 22 of the boards |
| **23 boards** | Arduino, Raspberry Pi Pico, ESP32, ESP8266, STM32, Teensy and micro:bit, with every pin explained |
| **Code editor** | Arduino C++, C, C++, assembly and MicroPython, with a serial monitor, a plotter and clear error messages |
| **Virtual boards** | Uno, Nano, Mega, Pico and ESP32 run real programs inside your circuit |
| **Debugger** | Stop at a line, step through the program and look at its variables (Uno and Nano) |
| **Open part data** | Pins, limits and symbols in our own words, each with its source |
| **28 examples** | From the first LED to a thermometer with a display, each with what you learn from it |

## A closer look

<table>
  <tr>
    <td width="50%"><img src="docs/images/breadboard.png" alt="A thermometer with a display on the 3D breadboard. The display shows 21.8 degrees"><br><b>3D breadboard.</b> A thermometer with a working display.</td>
    <td width="50%"><img src="docs/images/library-board.png" alt="The Library with a 3D model of an ESP32 board and a table of its pins"><br><b>Library.</b> Every board in 3D, with what each pin can do.</td>
  </tr>
  <tr>
    <td><img src="docs/images/code.png" alt="The code editor with an Arduino program, the build result and the serial monitor"><br><b>Code.</b> Build, run and debug in the same window.</td>
    <td><img src="docs/images/library-chip.png" alt="A 74HC595 chip in 3D with its 16 pins named and described"><br><b>Chips.</b> Pins, values, symbol and sources.</td>
  </tr>
</table>

## Get started

You need Linux, [Node.js](https://nodejs.org) 22.12 or newer, and Git.

```bash
git clone https://github.com/SharmaJi-1907/emb3d-circuit-lab.git anu
cd anu
npm install
npm start
```

Then open **Learn**, choose **Light an LED**, and press the green **Run**. The [user guide](docs/guides/USING_ANU.md) takes you from there to your first program.

To build the installers (`.deb` and AppImage) yourself, run `npm run anu:package`. They appear in `apps/desktop/release/`.

## What runs where

| Language | On a virtual board | On a real board |
|---|---|---|
| Arduino C++ | Uno, Nano, Mega, Pico | Boards with an installed board pack |
| C++ in `main.cpp` | Uno, Nano, Mega | AVR boards and Pico |
| C and assembly | Uno, Nano, Mega | AVR boards |
| MicroPython | Pico, ESP32 | Pico, ESP32 and ESP8266 |

> [!NOTE]
> Anu is in active development. The tag `v0.1.0-alpha.1` marks a first preview of the source code, and there are no installers to download yet. Uploading to real boards is built but still needs testing on hardware, and Windows has not been tried yet. The current limits are in [Known issues](docs/KNOWN_ISSUES.md).

## How it is built

```mermaid
flowchart LR
  subgraph window["Window (sandboxed)"]
    ui["ui<br/>schematic, 3D, code"]
    search["search<br/>exact answers"]
  end
  subgraph app["Desktop app"]
    main["main process<br/>files and permissions"]
    build["build<br/>compilers"]
    devices["devices<br/>ports and upload"]
  end
  subgraph simulator["Simulator process"]
    sim["sim<br/>circuit and virtual boards"]
  end
  data[("parts and boards<br/>data with sources")]
  ui <--> main
  ui <--> sim
  ui --- search
  main --- build
  main --- devices
  data --- ui
  data --- sim
```

```
apps/
  desktop/      The desktop app (Electron)
  website/      An earlier browser demo, kept working
packages/
  contract/     The types and messages everything shares
  document/     Projects: circuit, undo, files
  parts/        Every part as data
  boards/       Every board as data
  sim/          The simulator and the virtual boards
  build/        Compiling programs
  devices/      Real boards: ports, serial monitor, upload
  search/       Answers from Anu's own data
  ui/           The window
docs/           Guides, architecture and rules
```

Anu is written in strict TypeScript, with Electron, Three.js and Canvas 2D, and no UI framework. More in [Architecture](docs/ARCHITECTURE.md).

## Contribute

Contributions of every size are welcome: a new part, a clearer sentence, a bug report, or a test on a real board. Start with [CONTRIBUTING.md](CONTRIBUTING.md).

```bash
npm run test:anu    # types, unit tests and window tests
npm test            # everything, before a pull request
```

- **Found a bug?** [Open an issue](https://github.com/SharmaJi-1907/emb3d-circuit-lab/issues/new/choose)
- **Found a security problem?** Please report it [privately](SECURITY.md)
- **All documents:** [docs/README.md](docs/README.md)

## Licence and credits

Anu is free software under the [GNU General Public License, version 3 or later](LICENSE). Copyright © 2026 the Anu contributors.

The circuit simulator builds on a changed copy of the MIT-licensed engine of [Bredbord](packages/sim/vendor/bredbord/README.md). Work by others keeps its own licence: see the [engine's notices](packages/sim/vendor/bredbord/NOTICES.md) and the [virtual boards' licences](packages/sim/assets/LICENCES.txt). Product names belong to their owners. Anu is not connected to them.
