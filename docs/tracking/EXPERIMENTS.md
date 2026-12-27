# Experiments

Trials whose results drive a decision: what we tried, how we measured, and what we learned. A result that changes the plan gets an ADR or a ROADMAP change as well. Newest first.

Entry format:

```
## YYYY-MM-DD — what was tried
- Question:
- Setup (versions, data, hardware):
- How it was measured:
- Result (numbers):
- Decision / next step:
```

## Planned

| When | Experiment | Why |
|---|---|---|
| Phase 1 | Our simulator engine vs ngspice (`eecircuit-engine`): RC charge, diode, LED + resistor, 555 astable. Record the error and the time per step | To prove the engine is accurate enough, and fast enough for real time ([ADR 0005](../decisions/0005-simulator-engine.md)) |
| Phase 1 | Size and load time of `eecircuit-engine` in the browser | To decide whether it ships to users or is only used in tests |
| Phase 2 | GLB compression: the Uno model (4 MB) with meshopt + WebP, then its size and load time on a slow 4G profile | To meet the under-1 MB budget |
| Before Phase 8 | Small open models (licence allows public use) on a CPU server: words per second and answer quality on our evaluation set, with and without grounding | To choose the model and the server ([ADR 0007](../decisions/0007-ai-assistant.md)) |
| Phase 8 | LoRA fine-tune vs the base model on the evaluation set | Deploy only if it scores higher |

## Results

### 2026-12-27 — are the new virtual boards fast enough?

- **Question:** can a virtual Uno keep up with real time, now that sensors, displays and more boards are built in?
- **How it was measured:** processor time for each second in the circuit, over 3 seconds after a warm-up. The computer was very busy with other work (load about 35 on 8 cores), so a calm one is faster.
- **Result:** a knob that dims an LED 0.48 s, blink 0.28 s, PWM 0.24 s. The limit is 1 s.
- **Learned:** the desktop test that wants 0.95 of real time got 0.70 at a load of 28 and passed at a load of 20 (E40). The simulator is not the cause; it did not get enough of the processor.

### 2026-12-27 — is the 3D breadboard wired like the schematic?

- **Question:** when Anu places parts and wires on the breadboard by itself, is the result always the same circuit?
- **Setup:** an independent checker, written by an agent that did not write the breadboard. It knows only how a real breadboard is joined inside, follows every hole and wire, and compares the result with the schematic. It uses the same outlines of the 3D models as the app.
- **How it was measured:** the 28 examples, every part alone in three ways, and random circuits of up to 60 parts, some with parts moved by hand.
- **Result:**

| Check | Result |
|---|---|
| Wrong or missing joins that nobody is told about | 0 in the 28 examples, 0 in 1,200 random circuits on the final code (3,900 on an earlier one) |
| Parts that moved after saving and opening | 0 of 679 |
| 3D bodies inside each other | 0 in 1,200 circuits. Without the real outlines it was 203 |
| Wires that start under a part | 120 of 4,914. Anu says to plug them in first (D129) |
| Time to lay out, on a busy computer | half of them under 9 ms, 95% under 103 ms, the slowest 2.0 s (47 parts, 8 breadboards) |

- **Limits:** the power rails are taken as unbroken from end to end. On a breadboard with rails that are split in the middle, 3 of the 28 examples would need an extra wire. Nobody has built one of them on a real breadboard from the picture yet.
- **Decision:** the breadboard is always worked out from the schematic, never the other way round ([ADR 0017](../decisions/0017-3d-bench-parts-and-languages.md)).

### 2026-12-27 — start time and memory of the desktop app (check B)

- **Question:** does the app stay inside the plan's limits: 3 s to start, 600 MB when idle?
- **Setup:** the owner's laptop on Ubuntu, app built from the source, a new user folder each time, other programs running. Memory is each process's own share (Pss), added up.
- **Result:** started in 0.6, 1.3 and 2.0 s. Idle: 395, 395 and 393 MB. With every screen opened and a circuit running: 496 MB.
- **Limits:** the installed package may start a little differently.

### 2026-12-27 — how fast the 3D boards are

- **Question:** is the 3D Boards screen quick enough, with and without a graphics card?
- **Setup:** the owner's laptop. With its own graphics (Intel Iris Xe) in the desktop app, 1920 pixels wide; without, in Chrome's software drawing at 1366×768. Other programs were running.

| What | Graphics card | Software drawing, simple look | Software drawing, full look |
|---|---|---|---|
| Open, until the first picture | 1.5 s | about 1.6 s | about 7 s |
| Another board | 0.5 to 0.6 s | about 0.7 s | about 1.8 s |
| While turning | 60 pictures a second (95% within 17.5 ms) | 36 to 41 ms each | about 386 ms each |

- **Decision:** without a graphics card Anu uses the simple look by itself: no mirrored room, no smooth edges, fewer dots while turning.
- **Limits:** one graphics card only. Touch screens were not tried.

### 2026-12-27 — how big the download of the build tools is

- **Question:** what does "Get the build tools" fetch? The window said 37 MB.
- **How it was measured:** the sizes that `downloads.arduino.cc` gives for the files that arduino-cli 1.5.1 fetches on 64-bit Linux. Nothing was downloaded.

| What | Download |
|---|---|
| arduino-cli 1.5.1 | 17.6 MB |
| The lists of libraries and packs | 5.0 MB |
| Five helper tools (ports, serial monitor, code analysis) | 9.7 MB |
| **Together** | **32.3 MB** |

- **Result:** the window says "about 32 MB" now. Unpacked it takes about 125 MB, of which the list of libraries is 59 MB.
- **Also found:** `arduino-cli lib search` fetches its list again when it is more than an hour old, and fails without the internet (D94).

### 2026-12-27 — how often the Ask screen is right

- **Question:** does the answer engine (no model) answer beginners' questions rightly, and say so when it has no data?
- **How it was measured:** 228 questions with their answers were written as data before the engine. The expected numbers were worked out by a separate Python script.
- **Result:** the first run got 224 of 228. Two of the four were real faults: a question about something else that named "arduino" was not refused. Later 39 more questions were added, one for each mistake found by hand. The lead then asked 39 questions the author had not seen: the sums were right, and one answer was wrong in kind (a number of the simulator's model given as the "maximum voltage" of a diode). All of them pass now.
- **Later the same day:** an independent tester found 11 kinds of wrong answers (D115). 152 questions were added for them and their relatives; 120 of these failed before the fix, and all pass now. The lead then asked 36 new ones, six of them on two circuits: no wrong answer, and 11 times "no data" (D116).
- **What this does not prove:** the questions were written by AI, not by students.
- **Decision / next step:** try it with real students' questions before the model is trained on anything.

### 2026-12-27 — what debugging costs

- **Question:** does a program that can be stopped line by line still run in real time, and how much longer does its build take?
- **How it was measured:** the blink program on the virtual Uno: simulated seconds for each processor second, and the time of arduino-cli's build with a warm cache.
- **Result:** normal build 16.3 times real time, debug build 18.0, debug build with the debugger following 18.4, stepping over a `delay()` 13.1. The differences between the first three are noise. A debug build took 502 ms the first time and 105 ms again. The program grew from 942 to 1108 bytes.
- **Decision / next step:** fast enough. The debug build is kept apart from the normal one and is never uploaded.

### 2026-12-27 — how fast programs run on the virtual Uno

- **Question:** does an Arduino program run in real time on the owner's laptop?
- **How it was measured:** processor seconds for one simulated second after a second of warm-up, and the speed in the real desktop app each half second. The computer was busy with other work (load about 10 on 8 cores).
- **Result:** blink 0.18, PWM on an LED 0.13, the knob example (analog input, PWM and serial text) 0.29. In the desktop app the knob example reached 1.00 of real time. Until then it ran at 0.7 to 1.0 with one Anu, and at 0.4 to 1.0 with two, for up to 5 seconds: JavaScript is still translating the program.
- **Decision / next step:** fast enough. The "too much work" warning waits 5 seconds after a program starts (D88).

### 2026-12-27 — the ten lab circuits, built by an independent tester

- **Question:** does Anu give a student the right numbers?
- **How it was measured:** a tester that had not written the code chose its own values and compared Anu with formulas, datasheets and ngspice 46. Six of the circuits were also built with the mouse.
- **Result:** the first try passed 9 of 10. The Zener circuit was 6.8% too high, because its 5.1 V was used at no current and not at the datasheet's 49 mA. After the fix the diode is within 2% at 49 mA and at 21 mA.

| Circuit | Error | Limit |
|---|---|---|
| Voltage divider with a meter | 0.00% | 1% |
| LED and resistor, five colours | up to 1.6% | 3% |
| Resistor and capacitor | under 3 µV | 2% |
| Resistor and coil | 0.27% | 3% |
| Half-wave rectifier | 0.02% | 3% |
| 2N3904 as a switch | 0.6% | 3% |
| LM358 amplifier | 0.02% | 2% |
| 555 blinker | 0.03% | 2% |
| MOSFET, coil and diode, 1 kHz | 0.18% | 3% |

- **What this does not prove:** ngspice used the same model values, so it checks the arithmetic, not the real parts. No real part was measured.
- **Decision / next step:** these circuits become permanent tests and examples (row A1a).

### 2026-12-27 — how much work Anu's simulator needs

- **Question:** which circuits run in real time on the owner's laptop?
- **How it was measured:** seconds of work for one simulated second, in `packages/sim`, while other programs were running. Above 1.0 it cannot keep up, and Anu says so.
- **Result:**

| Circuit | Work |
|---|---|
| Battery, resistor and LED | 0.0007 |
| 555 blinking an LED | 0.003 |
| Bridge rectifier, 50 Hz | 0.03 |
| LM358 amplifier, 1 kHz | 0.25 |
| Motor on a MOSFET, 490 Hz / 5 kHz | 0.3 / 0.8 |
| The same at 20 / 31 kHz | **3.0 / 5.0** |
| MOSFET with a resistor and capacitor on its gate, 1 kHz | **2.4** |
| 100 LEDs and 10 transistors, each driven by its own chip output | 0.32 |
| The same, all driven by one signal generator | **4.3** |

- **Decision / next step:** good enough for the first lab circuits. Speeding up MOSFETs and many transistors on one source is a task for step 1.

### 2026-12-26 — a virtual ESP32 and a one-chip ESP32 pack (checks C and D)

- **Question:** can an ESP32 program run on a virtual chip, and can we install tools for one chip only?
- **Setup:** Espressif's `esp-emu` 1.6.0 (WebAssembly) in Node 20 and headless Chrome 158; arduino-cli 1.5.1 with our own trimmed index of core 4.0.0. The computer was busy with other tests.
- **Result:**

| What | Limit | Result |
|---|---|---|
| One-chip pack, download | 600 MB | **Pass:** 527 MB, 3 tools instead of 19. 1.5 GB on the disk |
| Builds with the network off | Builds | **Pass:** 9 to 14 s the first time, about 4 to 8 s after a change |
| Blink on the virtual ESP32 | 500 ms within 1% | **Pass:** 500.0 to 501.0 ms |
| Button, interrupt, analog input, PWM | See the values | **Pass.** Analog input reads 142 mV for anything lower |
| ESP32-S3, blink only | 500 ms within 1% | **Pass** |
| ESP32-C3, Espressif's demo programs only | Values arrive | **Pass** |
| Speed with `delay()` | Real time | **Pass:** 5 to 10 times faster than real |
| Speed when `loop()` never waits | Real time | **Miss:** 0.08 to 0.20 of real time |

- **Learned:** arduino-cli will not add a second chip's libraries later, so Anu has to unpack them itself. Bluetooth examples written for older versions do not compile with core 4.0.0.
- **Not tested:** the virtual ESP32 joined to our own simulator, Windows, a comparison with a real board, and esp32sim.
- **Decision / next step:** before step 2, try esp32sim for speed. The emulator's package says Apache-2.0 but its source is not published, so ask Espressif before shipping it.

### 2026-12-26 — a coil and a P-channel MOSFET in Bredbord's engine (check A)

- **Question:** can the engine run from our own circuit data, and handle a motor?
- **Setup:** a copy of Bredbord at commit `ca2ef26` with our changes, Node 20.20, ngspice 42 as the referee. Limits were written before the first run.
- **Result:**

| What | Limit | Result |
|---|---|---|
| Motor with a diode, 12 V, 490 Hz: average current | Within 3% of ngspice | **Pass:** 233.704 against 233.717 mA |
| The same, driven by a real compiled Nano program | Within 3% | **Pass:** 234.74 against 234.76 mA |
| Motor without the diode | Comes back, no false "not a number" | **Pass**, but showed millions of volts. With a breakdown value added: 55 V and a plain warning |
| P-channel MOSFET, on / off / switching | Within 3% | **Pass:** worst case 2.5% when only partly on |
| 555 timer | Within 1% of the simple formula | **Miss:** 3.1% long, or 1.8% with TI's typical values. Exact (0.00%) against the formula that includes the discharge pin's voltage, so the timing itself is right |
| Speed of the motor at 490 Hz / 5 kHz | 0.5 s of work per simulated second | **Pass:** 0.17 / 0.26 s |
| Speed at 20 kHz / 31 kHz | 0.5 s | **Miss:** 0.84 / 1.81 s |
| 300 random motor circuits | None stuck | **Miss:** 2 to 4 stuck, all with a capacitor or another load across a MOSFET. No false numbers |

- **Learned:** ngspice was wrong once, by 4%, because its time step was too coarse. It needs 1/1000 of the period or finer.
- **Decision:** the engine is chosen ([ADR 0012](../decisions/0012-simulation-engine.md)). Every call gets a time limit. Moving the MOSFET inside the main solver is a later task.

### 2026-12-26 — arduino-cli as Anu's build tool

- **Question:** can arduino-cli replace PlatformIO, so that Anu needs no Python?
- **Setup:** arduino-cli 1.5.1 and Arduino AVR core 1.8.8, already on the owner's laptop (Ubuntu 24.04). Network switched off for every build.
- **How it was measured:** three small sketches for the Nano, with `compile --json`. ESP32 sizes were added up from Espressif's package index for core 4.0.0; nothing was installed.
- **Result:**
  - Blink builds offline (924 bytes of 30,720).
  - A missing `;` is reported as JSON with file, line, column and message.
  - A library in an outside folder is used through `--library`, and nothing is copied into the sketch.
  - The program is one 37 MB file.
  - ESP32 tools, Linux / Windows: everything 2,200 / 2,403 MB; one classic ESP32 527 / 582 MB; one S3 563 / 618 MB; one C3 1,040 / 1,162 MB.
- **Limits:** no board was connected, so uploading was not tested. Installing a one-chip ESP32 pack was not tested. Windows was not tested.
- **Decision / next step:** proposed in [ANU_PLAN.md](../planning/ANU_PLAN.md). Test a one-chip ESP32 install next.

### 2026-12-26 — live circuit engine for Anu

- **Question:** which free engine should run Anu's live simulation: Brownout 0.10.0 or Bredbord (commit `ca2ef26`)?
- **Setup:** the owner's laptop (Intel i5-1135G7, Ubuntu 24.04), with ngspice 42 as the referee.
- **How it was measured:** seven circuits, with pass limits written before the tests.
- **Result:**

| Circuit | Limit | Brownout | Bredbord |
|---|---|---|---|
| Two-transistor blinker | Period within 2% | Pass | Pass (0.9% short) |
| 555 timer | Within 1% of the formula | Miss (1.2% long) | Miss (3.1% long, explained in the newer entry above) |
| Transistor amplifier | Within 2% | Pass | Pass |
| Motor driver with a coil | Within 3%, never hang | Miss at its default step, and one hang | Not possible yet: no coil part |
| Nano reads its own PWM | 514 ±4 | Fail (489) | Pass (513.8) |
| Nano reads a button 1,000 times | All right | Pass | Pass |
| 100 LEDs, 10 transistors, one Nano | 0.5 s of work per simulated second | Fail (4.8 s) | Pass (0.16 s) |
| Broken circuits | Clear message, no false numbers | Partly | Partly |

- **Decision / next step:** Bredbord is proposed, on one condition: add a coil and a P-channel MOSFET, and pass the motor circuit. Brownout is the backup. Nothing was compared with a real board.
