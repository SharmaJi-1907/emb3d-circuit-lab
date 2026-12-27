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

Anu does not use these, or does them itself:

- the 6502 computer with its memories, BASIC and Doom, the colour screens on SPI, the USB serial module, the crystal
- everything that makes samples of sound (`amp.ts`, `ear.ts`, the voices of the buzzers): see `sounders.ts` below
- the breadboard and its wires. Pins are plain net numbers and the caller says which nets a supply holds. A Nano's 5V
  net has to be given that way too (it stands for the USB cable)
- its meters, its oscilloscope, the power module, the sketches that need EEPROM
- the lamp over the desk (`setDeskLamp()` in `sim/modules/photoresistor.ts`): the light is a value of the part
- of the Pico and the ESP32: fetching and saving their programs, their threads, screens and networks. A program is
  an `image` that is made before
- the sketches built into the Nano (`Pins`, `blink`, `SKETCHES`, `sketchOf`, `BOOT_TIME` in `sim/nano.ts`). A Nano
  without a program does nothing: every pin is an input. A program starts at once, with no wait for a bootloader

The 5 V and 3.3 V pins of the boards, VIN and the USB cable are our own parts around the chip (`packages/sim/src/boards`):
the engine's `LD1117V33`, `L7805`, `RT6150B-33`, Schottky diodes and a supply.

### Added

- the Zener diodes 1N4728A (3.3 V) and 1N4742A (12 V), with `zenerAmps` and `zenerOhms` on `DiodeDef`, and the MOSFETs 2N7000
  and IRF520
- `inductor`, `IRF9540` (P-channel MOSFET), 74HC00, 74HC04, 74HC08, 74HC32 and 74HC86
- the 74HC twins of 02, 10, 11, 27, 74, 125, 138, 139, 157, 161, 193, 245 and 273 (`HC_TWINS` in `sim/chips.ts`), and the
  74HC14, whose thresholds are a share of its supply (`schmitt.share`)
- the Schottky diodes 1N5817 and 1N5819, and the `RT6150B-33` regulator of a Pico (`sim/modules/power.ts`)
- the ATmega2560 of an Arduino Mega. `sim/avr-chips.ts` has what differs between it and the ATmega328P, from their
  datasheets; `sim/arduino.ts` is the chip model of both boards, and `sim/nano.ts` and `sim/mega.ts` are their pins.
  `avr.ts` takes the chip and has as many serial ports as it does; `avr-jit.ts` knows its longer addresses;
  `avr-timer.ts` does the third output of a timer, which avr8js leaves out. Its differential analog inputs are missing
- `takeSerial()`, `flash()` and `fault` for the Pico and the ESP32: a program that crashes keeps its pins, and `fault`
  says why in plain words. With `compile` false an ESP32 runs without translating
- `sim/modules/sounders.ts`: the passive buzzer and a small loudspeaker. They only say which tone they are driven with
- `restarted` in the results: boards whose supply fell so low that they started again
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
  the engine had all along. The same is true of `modules`, `lcds`, `segments`, `setWallClock()`, `makePico()`, `makeEsp32()`, the second
  argument of `update()` (the keys held down) and the classes of the modules that our code reads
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
- A write to a register of a peripheral with STS took one cycle in translated code, not two (`nine()` in
  `sim/avr-jit.ts`), so a program ran a little too fast.
- The I2C, the SPI and the serial ports 1 and 2 of an ESP32 work on wires. A reset of the chip in `esp32.wasm` takes them
  off the pins for good, and it is powered twice at the start. A reset now makes a new chip with the flash of the old one
  (`BoardCore.restarted()` in `sim/board/core.ts`). The limit: after any reset `machine.reset_cause()` says it was the
  power (1), and what was kept in RTC memory is gone.
- A regulator whose output is shorted or pulled under its GND, on an input that gives less than it could take (the
  3.3 V pin of a board on USB), started and stopped for ever and took 100 times real time (`rests` and `gives` in
  `sim/modules/power.ts`). It also says that it is shorted, or backwards.
- An Arduino goes off at 2.7 V and not at 4 V (`supply` of `AVR` in `sim/chips.ts`): that is where its fuses put the
  brown-out reset. One servo that starts on USB, which pulls its 5 V down to 3.6 V for about 2 ms, made it start again.
  After such a reset it now waits 66 ms, as the fuses say (`START_UP` in `sim/arduino.ts`).
- The IRF520 has the resistance its datasheet gives at 10 V and 5.5 A (0.27 Ω).
- The TL072 works from 4.5 V and stands 42 V, as TI's SLOS080W (sections 5.1 and 5.3) says for its DIP-8 package.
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
