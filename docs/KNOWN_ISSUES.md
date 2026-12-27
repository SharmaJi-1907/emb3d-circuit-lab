# Known issues

Problems we know about and have not fixed yet. If you find a new one, please [open an issue](https://github.com/SharmaJi-1907/emb3d-circuit-lab/issues). For a security problem, follow [SECURITY.md](../SECURITY.md).

🟠 important · 🟡 medium · ⚪ small

## Not tried yet

- **No real board has been connected yet.** Upload, the serial monitor and installing MicroPython were tested with stand-ins only.
- **Windows** has not been tried.

## Simulator

| # | | Problem |
|---|---|---|
| D64 | 🟠 | Three kinds of circuit are slower than real time: PWM at 20 kHz and above, a MOSFET with a resistor and capacitor on its gate, and about 100 LEDs on one source. Anu says so, and the values stay right |
| D62 | 🟡 | Currents can be wrong in three rare cases: two chip outputs drive against each other, the GND of a chip is not on a fixed voltage, or a supply is at its limit. The voltages are right |
| D96 | 🟡 | Two circuits without a common ground still work together, which they would not in real life. Anu warns about it |
| D98 | 🟡 | A supply pin of the Uno joined to a wrong voltage makes the simulation very slow. Anu warns about it |
| D118 | 🟡 | Some overloads get no warning yet: a 74LS output that gives too much current, and a ULN2003A with COM open and a plain coil. The 2N2222 is warned about later than its data sheet advises |
| D74 | ⚪ | Swapped inputs on an inverting op-amp amplifier get no warning |
| D80 | ⚪ | A signal through a large resistor into a chip can give a false "input over supply" warning |
| D81 | ⚪ | An LM358 follower with its input at the supply voltage gets no warning, though its output stays 1.4 V lower |
| D119 | ⚪ | The output of the 555 stays at 3.3 V on a 5 V supply, even with a resistor to 5 V |
| D120 | ⚪ | The thermistor follows a formula and differs from the maker's table when it is cold: 105 kΩ in place of 87.4 kΩ at −20 °C |

## Boards and programs

| # | | Problem |
|---|---|---|
| D111 | 🟡 | With two boards in a circuit, only the first gets the program |
| D124 | ⚪ | The virtual ESP32 runs MicroPython only, has no Wi-Fi, and always reports "power on" as the reason of a reset |
| D99 | ⚪ | "Back to time zero" also empties the EEPROM of the virtual board |
| D113 | ⚪ | Debugger: breakpoints are not saved, they cannot have a condition, and only the variables of the innermost function and of the whole program are shown |
| D121 | ⚪ | Programs on the virtual Uno run 4 to 9% slower than they did before the virtual Mega was added |
| D132 | ⚪ | Another program on the same computer can stop Anu from opening a serial port. Anu closes the port and says so. The other program cannot read or write the board |

## Parts and boards data

| # | | Problem |
|---|---|---|
| D122 | ⚪ | The pin order of these ready-made modules was not compared with a maker's drawing, and sellers often change it: OLED, BME280, MPU-6050, TM1637, MAX7219, joystick, relay module and motion sensor. **Trust the letters printed on your module** |
| D101 | ⚪ | Small gaps in the 3D boards: a few pin names are not printed for lack of room, and the TX and RX lights stay dark |
| D110 | ⚪ | "Digital" lists 22 pins of the Uno where the facts say 14, because it also counts A0 to A5, SDA and SCL |

## 3D breadboard

| # | | Problem |
|---|---|---|
| D123 | 🟡 | Deleting a part or adding a wire can move other parts. The wiring stays right |
| D129 | ⚪ | In a crowded circuit some wires start under a part. Anu says which wires to plug in first |
| D130 | ⚪ | There is no half-size breadboard, and a circuit with more than 200 parts is shown in the schematic only |

## Window

| # | | Problem |
|---|---|---|
| D116 | 🟡 | Ask says "no data" to some early questions of beginners, for example whether the Uno has Wi-Fi |
| D109 | ⚪ | Anu trusts a project by its folder and ID, not by its files. If somebody replaces the files of a trusted project, Anu does not ask again |
| D76, D100, D131 | ⚪ | Small display details: a very small voltage can be shown as a reading, and the card of a picked part covers the bottom right corner of the page |
| D112 | ⚪ | `Esc`, then `Tab` leaves the code editor, but only a screen reader is told so |
| D139 | ⚪ | Typing in the code editor writes one line about a blocked style into the developer console. Nothing visible is missing |
| D140 | ⚪ | On a computer without the font Noto Sans, letters are a little wider. A few things are then cut off by some pixels, for example the last category of the parts panel and the measured values of a part in a small window |

## Development

| # | | Problem |
|---|---|---|
| E31 | 🟡 | `npm audit` reports problems in development tools, two of them critical. The worst two affect Windows only |
| E34 | 🟡 | ESLint checks JavaScript only. The TypeScript code is checked by the compiler |
| E40 | 🟡 | A few tests that depend on speed can fail on a very busy computer. Run them again alone |
