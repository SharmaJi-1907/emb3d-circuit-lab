# Bugs

Open bugs and cleanup, **found but not yet fixed**. Every issue from the original report (A1–F12, D49–E27) is fixed and kept in [FIX_PLAN.md](../archive/FIX_PLAN.md). Bugs in the website demo stay listed, but Anu comes first. New codes continue from there: **D** logic, **E** cleanup and project health, **F** layout and CSS.

How to add one: take the next free code, say how it was found and whether it was **measured** or only **read in the code**, and note where it lives. When it is fixed, mark it ✅ with the branch, and move it to "Fixed" below.

Severity: 🔴 critical · 🟠 high · 🟡 medium · ⚪ low

## Open

| # | Sev | Problem | Found | Where |
|---|---|---|---|---|
| D55 | 🟡 | **The Uno pin list isn't checked against the official pinout.** It was written from the standard shield layout in #32 (D50); the ESP32, Pi 4 and Blue Pill lists were checked against sources | #32, read | [src/data/boards.js](../../src/data/boards.js) |
| D56 | ⚪ | **The HC-SR04 3D model's pin header sits off the board's edge** (x 1.05–1.35 on a board ±0.9 wide) | #32, read in the code, not seen on screen | [models/boards.js](../../src/engines/three-viewer/models/boards.js) |
| D57 | ⚪ | **A 3D pin highlight can end up on the wrong pin.** Hovering a pin-table row highlights that pin in 3D, with nothing to undo it on mouse-out; hovering then leaving a pin in 3D removes the clicked pin's highlight | #32, read in the code, not tested | [viewer.view.js](../../src/views/viewer.view.js), [three-viewer/index.js](../../src/engines/three-viewer/index.js) |
| D58 | 🟠 | **Website: the ESP32-WROOM-32 pin list is wrong for pins 20–38.** An extra "VDD" at pin 20 shifts the rest. In Espressif's datasheet, 20 is SCK/CLK, 32 is not connected and 38 is GND | 2026-12-26, checked against the datasheet | [components.js](../../src/data/components.js) |
| D59 | 🟡 | **Website: the ATmega328P list gives INT0 to PD0 and INT1 to PD1.** They belong to PD2 and PD3 only. It also gives 40 mA as a normal pin current; Arduino's sheet says 20 mA | 2026-12-26, checked against Arduino's `pins_arduino.h` | [components.js](../../src/data/components.js) |
| D60 | 🟡 | **Website: the MPU-6050 pin list looks wrong** (GND on 12 of 24 pins, and SPI, which only the MPU-6000 has) | 2026-12-26, from memory, no datasheet at hand | [components.js](../../src/data/components.js) |
| E31 | 🟡 | **`npm audit` reports problems in development tools** (7 in Vite and ESLint's helpers, 14 with Electron's build tools): 2 critical among them. The worst two only affect Windows. `npm audit fix` can fix them | 2026-12-26, measured | `package-lock.json` |
| D62 | 🟡 | **Anu: currents can be wrong in three rare cases:** two chip outputs fight each other, a chip's GND is not on a fixed voltage, or a supply is at its limit. The voltages are right, and Anu warns about the first and the last | 2026-12-27, measured | [packages/sim/src/](../../packages/sim/src/) |
| D64 | 🟠 | **Anu: three kinds of circuit are slower than real time:** PWM at 20 kHz and above, a MOSFET with a resistor and capacitor on its gate, and about 100 LEDs on one source. Anu says that it is slow, and the values stay right. Numbers in [EXPERIMENTS.md](EXPERIMENTS.md) | 2026-12-27, measured | [packages/sim/vendor/](../../packages/sim/vendor/) |
| D74 | ⚪ | **Anu: swapped inputs on an inverting op-amp amplifier get no warning.** The same wiring is also a correct Schmitt trigger, so the two cannot be told apart. The other missing warnings are fixed | 2026-12-27, measured | [packages/sim/src/warnings.ts](../../packages/sim/src/warnings.ts) |
| D76 | ⚪ | **Anu: small things:** "joined to nothing" does not say which pin; the short-circuit warning does not name the ammeter; "Running at…" is cut off on a narrow window; example wires can run over a chip; −52 nV is shown as a reading; transistors show no package pin numbers; moving right and then left leaves an undo step that does nothing; an LED on a very slow wave is called backwards | 2026-12-27, measured | `packages/` |
| D80 | ⚪ | **Anu: a signal through a big resistor into a chip can give a false "input over supply" warning.** Real chips have protection diodes that hold the pin; the engine has none | 2026-12-27, reported by the agent that wrote it | [packages/sim/src/](../../packages/sim/src/) |
| D81 | ⚪ | **Anu: an LM358 follower with its input at V+ gets no warning, though its output stops 1.4 V lower** | 2026-12-27, measured by the agent | [packages/sim/src/](../../packages/sim/src/) |
| D96 | 🟡 | **Anu: two circuits without a common ground still work together in the simulator.** Every floating circuit is held by 1 GΩ, so a signal between them arrives, which it would not in real life. Anu warns about it since D90 | 2026-12-27, measured by the independent tester | [packages/sim/src/](../../packages/sim/src/) |
| D98 | 🟡 | **Anu: a supply pin of the Uno joined to the wrong voltage is very slow:** 3.3 V to GND takes 3.7 s for each simulated second, 5 V to 3.3 V takes 17 s. Anu warns, and says that the circuit does not settle | 2026-12-27, measured by the independent tester | [packages/sim/vendor/](../../packages/sim/vendor/bredbord/) |
| D99 | ⚪ | **Anu: "Back to time zero" also empties the EEPROM of the virtual board.** A real one keeps it without power | 2026-12-27, measured by the independent tester | [packages/sim/src/](../../packages/sim/src/) |
| D100 | ⚪ | **Anu: small things in the window:** a wire let go outside the window stays loose on the pointer; a code file that is not text opens without a notice; one Tab stop after the oscilloscope is on nothing | 2026-12-27, measured by the independent tester | [packages/ui/src/](../../packages/ui/src/) |
| D109 | ⚪ | **Anu trusts a project by its folder and its ID, not by its files.** When files in a trusted project are replaced by somebody else's and the ID stays the same, it is not asked again. Code editors work the same way | 2026-12-27, measured by the second independent tester | [trust.ts](../../apps/desktop/src/trust.ts) |
| D110 | ⚪ | **Anu: on the 3D Boards screen, "Digital" lists 22 pins of the Uno and the facts say 14.** The list has every pin that can be digital, also A0 to A5 and their second names SDA and SCL | 2026-12-27, measured by the second independent tester | [pins.ts](../../packages/ui/src/boards/pins.ts) |
| D111 | 🟡 | **Anu: with two Unos in a circuit only the first gets the program and the pin names**, and nothing says so. One program for each project is a limit of the first version (ADR 0016) | 2026-12-27, measured by the second independent tester | [boards.ts](../../packages/ui/src/code/boards.ts) |
| D112 | ⚪ | **Anu: "Esc, then Tab" leaves the code editor, but only a screen reader is told so** | 2026-12-27, measured by the second independent tester | [code-mirror.ts](../../packages/ui/src/code/code-mirror.ts) |
| D113 | ⚪ | **Anu: limits of the debugger:** the lines to stop at are not saved with the project; there is no stop on a condition and no list of watched values; only the variables of the innermost function and of the whole program are shown; "not set yet" can be wrong when two statements share a line; a variable the compiler dropped says "no value here" | 2026-12-27, reported by the agent that wrote it | [debug.ts](../../packages/ui/src/logic/debug.ts) |
| D116 | 🟡 | **Anu: Ask says "no data" to some questions a beginner asks early:** which pin the built-in LED is on, 9 V on pin 13, 12 V on VIN, whether the ESP32 takes 5 V, whether the Uno has wifi, several LEDs in series. Saying so is honest, but the board data has some of these answers | 2026-12-27, measured with 36 questions its author had not seen | [packages/search/src/](../../packages/search/src/) |
| D101 | ⚪ | **Anu: small gaps in the 3D boards:** on the Nano D5 and D6 are not printed on the board, and on the Uno SDA and SCL are not, for lack of room; the TX and RX lights stay dark; the rounded corners of the Uno are straight cuts | 2026-12-27, reported by the agent that wrote it | [packages/ui/src/boards/](../../packages/ui/src/boards/) |
| E36 | ⚪ | **Anu: board colour, estimates and "usual current" live beside the contract** (`BoardNotes`), and a source cannot be tied to one pin. The stand-in simulator of the window tests measures a board's pins against its first GND pin and knows only `13` and `LED_BUILTIN` as the light | 2026-12-27, reported by the agent that wrote it | [notes.ts](../../packages/boards/src/notes.ts), [fake-sim.ts](../../packages/ui/test/fake-sim.ts) |
| E34 | 🟡 | **ESLint checks only the website.** Anu's TypeScript is checked by the compiler, not by lint rules, so "0 warnings" says nothing about Anu | 2026-12-27, read in `eslint.config.js` | [eslint.config.js](../../eslint.config.js) |
| E28 | ⚪ | **Hard-coded colours on canvases and 3D materials**, against [CODING_STANDARDS.md](../rules/CODING_STANDARDS.md): the Board Explorer drawing, the background, the oscilloscope (the `--lcd-*` tokens exist) and the 3D `PIN_COLORS`, which copy the `--pin-*` values | #32, measured with grep | `boards.view.js`, `circuit-bg.js`, `simulator/index.js`, `three-viewer/` |
| E29 | ⚪ | **About 25 inline layout styles left in `index.html`** (Settings, Projects header and grid, Simulator toolbar, shortcuts pop-up). There are no colours, but Settings has no stylesheet of its own | #32, measured with grep | [index.html](../../index.html) |
| E30 | ⚪ | **Inline `onclick` handlers** in `index.html` and generated HTML stop a strict CSP. Planned in roadmap row R0c | #32, read | `src/views/`, `index.html` |

## Fixed

| # | Problem | Fixed in |
|---|---|---|
| D67 | Anu could lose work: no safety copy while the user never paused, a value still being typed was not saved, a copy that could not be deleted kept the window from closing, and an old copy could be offered over newer work | `chore/ci-github-actions` |
| D68 | Anu: a project that cannot be read, or hostile text in a file, failed without a message | `chore/ci-github-actions` |
| D69 | Anu: a link called `.anu` in a project folder made the safety copy land outside the project | `chore/ci-github-actions` |
| D70 | Anu: after four crashes of the simulator only a restart of Anu brought it back | `chore/ci-github-actions` |
| D71 | Anu: the oscilloscope showed a wrong frequency and average when the wave was too fast for the screen | `chore/ci-github-actions` |
| D72 | Anu: the Zener diode was 0.3 V too high, an LED's brightness could be "NaN%", and there were false warnings for a resonance circuit and for two LEDs in opposite directions | `chore/ci-github-actions` |
| D77 | Anu: a close or New right after answering a question was ignored, because the answer only came with the browser's next frame | `chore/ci-github-actions` |
| E32 | A window test measured text contrast while a button was still fading to its new colour, and failed about one time in three | `chore/ci-github-actions` |
| E33 | The stored ngspice current of the motor circuit was 1.8% too high: its time step was too coarse. The 3% limit had hidden it | `chore/ci-github-actions` |
| D61 | Anu: logic that feeds back into itself (a latch, a gate on its own input) never settled | `chore/ci-github-actions` |
| D63 | Anu: meters jumped on PWM and alternating voltage. The simulator now sends averages and RMS values, within 1% of the formulas | `chore/ci-github-actions` |
| D65 | Anu: a closed switch was drawn like an open one | `chore/ci-github-actions` |
| D66 | Anu: six warnings had no test | `chore/ci-github-actions` |
| D75 | Anu: a 7805 used too much current itself. It takes 4.2 mA now, as in the datasheet | `chore/ci-github-actions` |
| D82 | Anu followed a link in place of `circuit.json`, `anu.json` or the unsaved work, so a project from somebody else could make it read another file of the user's | `chore/ci-github-actions` |
| D83 | Anu: a part could be made with an ID that a saved file cannot hold, and was lost on opening | `chore/ci-github-actions` |
| D79 | Anu: the 3.3 V pin of the virtual Uno and Nano gave up to 800 mA without a warning. It warns above the 50 mA of Arduino's pinout sheets now | `chore/ci-github-actions` |
| D73 | Anu: pins that touch after a move with the arrow keys were not joined. They are now, in the same undo step | `chore/ci-github-actions` |
| D78 | Anu: closing the window, or New, while a save was running did nothing and said nothing | `chore/ci-github-actions` |
| D86 | Anu: a program on a virtual board could not run in the browser version, whose rules forbid code made from text. It goes an instruction at a time there now, slower but with the same results | `chore/ci-github-actions` |
| D87 | Anu: "Power it uses" said 0 W for an LED dimmed by switching, because it was the power of one moment. It is the average now | `chore/ci-github-actions` |
| D88 | Anu: a first program was called "too much work" while the simulator was still warming up. A program has 5 s for that now | `chore/ci-github-actions` |
| D84 | Anu: the size shown before fetching the build tools was wrong (37 MB was the unpacked program). The whole download is 32 MB, measured | `chore/ci-github-actions` |
| D89 | Anu: a warning that was over, such as the current of a starting motor, stayed in the list for ever | `chore/ci-github-actions` |
| D90 | Anu: nothing was said when two circuits that exchange a signal have no common ground | `chore/ci-github-actions` |
| D91 | Anu: the Code screen said "Running" for a board that no power reaches | `chore/ci-github-actions` |
| D92 | Anu: beginner hints that led the wrong way, such as "declare `high`" where `HIGH` was meant, and one mistake listed several times | `chore/ci-github-actions` |
| D93 | Anu: a program that prints without a pause made the simulator 3 times slower than real time | `chore/ci-github-actions` |
| D94 | Anu: libraries could not be searched without the internet once the stored list was more than an hour old: arduino-cli wants a new one by itself then | `chore/ci-github-actions` |
| D95 | Anu: a very long text for the serial port of a virtual board stopped the simulator, and the serial monitor kept the words of the program before after a new Run | `chore/ci-github-actions` |
| E35 | A window test looked at a blinking LED once a second, as often as it blinks, so it could miss the change until its time was up | `chore/ci-github-actions` |
| D97 | Anu: a 7805 with IN and GND swapped got no warning | `chore/ci-github-actions` |
| D85 | Anu asked for ever whether the user trusts their own new project, when it was made after looking at somebody else’s | `chore/ci-github-actions` |
| D102 | 🔴 Anu built somebody else’s project without the question, after a project of the user’s own could not be opened. The window now says which project it has, and the main process no longer guesses | `chore/ci-github-actions` |
| D103 | Anu took another project in a trusted folder for the trusted one. The project’s ID counts too now | `chore/ci-github-actions` |
| D104 | Anu: the connection doctor blamed brltty for every silent chip, used what an old upload said about a new board, blamed the port for another file, and called Windows computers unplugged. It now looks at the rules of this computer, and says when it cannot know | `chore/ci-github-actions` |
| D105 | Anu: `pins.h` could give two parts the same name, or a name the Arduino core has | `chore/ci-github-actions` |
| D106 | Anu: a code file called `sketch.ino.cpp` was accepted and then left out of the build. A refused name now has its reason | `chore/ci-github-actions` |
| D107 | Anu: closing the packs window during a download let it go on unseen. It asks now, and stops it | `chore/ci-github-actions` |
| D108 | Anu: 3D Boards: only the small button in a row of the table took a click, a pin lost its mark in the circuit after Undo, and a pin that nothing holds looked as if the power was off | `chore/ci-github-actions` |
| D114 | Anu: with a program stopped at a line, a lit LED showed 100% brightness and 0 A: the meters still showed the average with the dark time before. They show that moment now | `chore/ci-github-actions` |
| E37 | The test that stops a build waited 20 s for the compiler to start, which was too short on a busy computer. It waits up to 60 s now, and fails at once when the build ends first | `chore/ci-github-actions` |
| D115 | 🔴 Anu: Ask gave confident wrong answers: 12 V or VIN as the most a pin can take, the opposite of what was asked ("which pins are *not*…"), 20 digital and 8 analog pins on the Uno, a serial port on the ESP32's D15, a board for the part label R3, a resistor for an LED on the mains. It answers these rightly now, and warns of danger above 50 V | `chore/ci-github-actions` |
| E38 | The installer had free packages in it without the text of their licences, which MIT asks for. The build collects them now (18 packages), and stops at a licence it does not know | `chore/ci-github-actions` |
