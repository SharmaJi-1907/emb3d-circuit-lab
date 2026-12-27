# Bredbord's simulator engine (vendored)

The engine that works out Anu's circuits. Only the files our bundle reaches are here.

- Source: https://github.com/qs-1/bredbord (MIT, see `LICENSE`; the rest in `NOTICES.md`)
- Commit: `ca2ef26a89add7079d000102a0bf5bdca7b02765`
- What is what: `engine/` is Bredbord's code with the changes below. `index.js` and `index.d.ts` are ours and are the
  only way in: our own code never imports from `engine/`. `check.ts` fails to compile when `index.d.ts` and the engine
  disagree. `tsconfig.json` has Bredbord's looser settings, so ours stay strict.

Check the types with `node_modules/.bin/tsc -p packages/sim/vendor/bredbord`.

## What we changed

### Left out

Anu does not use these yet, or does them itself:

- Raspberry Pi Pico, ESP32, the 6502 computer with its memories, BASIC and Doom
- screens, sensors, L293D, ULN2003A, the passive buzzer, everything that makes sound
- the breadboard and its wires. Pins are plain net numbers and the caller says which nets a supply holds. A Nano's 5V
  net has to be given that way too (it stands for the USB cable)
- its meters, its oscilloscope, the power module, the sketches that need EEPROM
- the sketches built into the Nano (`Pins`, `blink`, `SKETCHES`, `sketchOf`, `BOOT_TIME` in `sim/nano.ts`). A Nano
  without a program does nothing: every pin is an input. A program starts at once, with no wait for a bootloader

The Nano (ATmega328P on avr8js) is what Anu's Arduino Uno and Nano run on (`packages/sim/src/devices.ts`). Its 5V and
3.3 V pins, VIN and the USB cable are parts of ours round it: the engine's `LD1117V33` and `L7805` and a supply.

### Added

- `inductor`, `IRF9540` (P-channel MOSFET), 74HC00, 74HC04, 74HC08, 74HC32 and 74HC86
- `pinAmps()`: the current into every pin of every part
- supplies with a current limit that are part of the circuit (`supplies` in the document, `given()`). They replace the
  engine's own limit, which went wrong with a coil straight across a supply
- a signal generator whose GND, or whose OUT, is on any net (`openVolts()`)
- `takeSerial(id)`: what a board's program has printed since the last call (`fresh` in `sim/avr.ts`, `takeSerial()`
  in `AvrRun` of `sim/chips.ts` and in `Simulator`)
- `moving`: whether any voltage is still on its way, so that a meter knows when to look more than once
- `allVolts(out)`: every net's voltage in one go. One call of `netVolts()` for each net cost 5 % of real time with
  100 LEDs
- `index.js` also gives out `parseFirmwareHex` and `encodeBytes`, to turn a compiled program (Intel HEX) into what
  `firmware` in a part takes. `index.d.ts` has `firmware`, `mcus`, `nextEventTime()`, `restart()` and `type()`, which
  the engine had all along
- a watcher for a board's program, for the debugger (`ProgramWatch` in `sim/chips.ts`, `watch(id, watch)` and
  `rouse(id)` in `Simulator`, also in `index.d.ts`). It marks instructions; before a marked one runs it is asked
  whether the program stops there (`run()` and `stopped()` in `sim/avr.ts`). The translated code ends at every
  mark (`AvrJit.cut()` and `marks` in `sim/avr-jit.ts`). A stopped program does nothing until it is let go, and the
  circuit's time is held by whoever runs the engine. Without a watcher, and with one that has no marks, nothing is
  different
- `still()`: forgets the averages of the last frame, so that lights show how bright they are at this moment

### Put right

- The end of a step could land just before an event for ever, and the circuit froze (`land()`).
- A MOSFET lets go above its voltage limit, so a coil's spike has an end.
- Pin 7 of the 555 has a drive of its own.
- `SHUT` in `stepped.ts` is 1e-9, not 1e-7. A supply's valve let 0.1 mA through the wrong way, and the circuit froze.
- A 5 V regulator looks again after its state changes. With its output straight on a supply it gave 250 A.
- A transistor with C and E both on supplies belongs with its base. It crashed the engine.
- An output with an open input, or with no voltage, no longer reports a current that does not flow
  (`ampCurrent`, `slotCurrent`).
- 1 GΩ counts as a connection (`G_TIED`), so a battery that floats still works.
- A Zener diode has its voltage at the 49 mA of its datasheet, not at no current. It was 0.3 V too high.
- The brightness of an LED held backwards was not a number.
- The deadline is looked at after every event, not every few.
- Logic that feeds itself comes to rest (`settle()` and `step()` in `sim/simulator.ts`). Two gates that feed each
  other and change at the same moment went round for ever. After half of its passes it now lets one chip change at a
  time, and of a logic chip one output at a time, as real gates do, which are never equally fast. A ring of three
  inverters has no rest and still says so.
- A regulator takes 4.2 mA for itself at any input (`IDLE_AMPS` in `sim/modules/power.ts`; TI µA7805, SLVS056P, bias
  current). It was a resistance of 2 kΩ: 15 mA at 30 V.
- A problem that is over, such as the current of a motor that starts, is listed for half a second more and not for ever
  (`keepListed()` in `sim/simulator.ts`).
- A program that prints without a pause at 115200 baud took 3 times real time. The bits of its fast serial port are no
  longer put on the TX pin one by one when nothing is on that pin and nobody looks at it (`sendSerial()` in `sim/avr.ts`).
- A program also runs where the page's rules forbid code made from text (`make()` in `sim/avr-jit.ts`): an
  instruction at a time, slower, with the same results.

### Warnings

Those about hot resistors, LED current, supplies and capacitors the wrong way round are gone from the engine:
`packages/sim/src/warnings.ts` does them.

## How to update

1. Get Bredbord at the commit above and at the new one, and read what changed between them in the files under
   `engine/` (they have the same place under Bredbord's `src/engine/`).
2. Bring over only what we need, by hand. Copying whole files would undo the changes above.
3. Run both type checks and `node_modules/.bin/vitest run packages/sim`. The tests compare the engine with formulas and
   with ngspice.
4. Change the commit, and the lists above.
