# Changelog

All important changes to this project. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased] — Anu 0.1.0

The first version of **Anu**, a free electronics lab for the desktop.

### Added

**Circuits**
- A circuit editor with live voltages and currents, glowing LEDs, undo, and full use from the keyboard.
- 142 parts, among them 22 of the boards: passive parts, transistors, logic chips, timers, op-amps, regulators, sensors, displays, motors and more.
- A two-channel oscilloscope, and meters with average and RMS values.
- Warnings in plain words, for example for a missing resistor, a short circuit or 5 V on a 3.3 V pin.
- Sound for buzzers and the speaker, off at first.

**3D**
- The circuit on a 3D breadboard, beside the schematic. Anu places the parts and wires by itself.
- The Library: 23 boards and every part in 3D, with pins, limits, symbol and sources.

**Code**
- Virtual Arduino Uno, Nano and Mega, Raspberry Pi Pico and ESP32 that run real programs in the circuit.
- An editor for Arduino C++, C, C++, assembly and MicroPython, with mistakes explained in plain words.
- A serial monitor with a plotter, board packs and libraries.
- A line-by-line debugger for the virtual Uno and Nano.
- Pin names from the circuit, in a file `pins.h` that Anu keeps up to date.
- Upload, MicroPython installation and a connection check for real boards. Not yet tried with a real board.

**Learning**
- 28 examples in groups, a welcome page and a short tour.
- Ask: exact answers and calculations from Anu's own data, with their sources and without the internet.

**App**
- Projects are folders of readable files, with safe saving and recovery after a crash.
- Dark and light themes.
- Linux installers: `.deb` and AppImage.

### Security

- The window is sandboxed, without access to files or the network.
- Anu asks before it builds a project from somebody else, and before it erases a board.
- Downloads are checked before they are used.

## Before Anu: the website demo

- The browser demo that this project started with: a 3D component viewer, a circuit simulator, board pinouts and a component library. It is kept in `apps/website` and gets no new features.
