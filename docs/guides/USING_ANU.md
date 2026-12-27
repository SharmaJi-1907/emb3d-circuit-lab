# Using Anu

For anyone who opens Anu for the first time. No experience needed.

**Start it:** `npm run anu` in the project folder, or the installed app. Anu works without the internet. It downloads something only when you ask for it or agree to it: the build tools, board packs, libraries, and MicroPython for a real board.

## Your first circuit (2 minutes)

1. Open **Learn** in the menu at the left and choose the LED example. Or place parts yourself on **Design**: click a part in the list, then click on the page.
2. Join two pins: click the first pin, then the second. A wire goes between them.
3. Press the green **Run** (`P`). The wires take the colour of their voltage, dots show the current, and the LED glows.
4. Click a part. Its card opens, with its values, what it measures now, its **Pins** and its **Datasheet**.
5. Change the resistor while it runs, and watch the current follow.

**Warnings**, under the drawing, say in plain words what is wrong, for example a missing resistor or a short circuit. Click one to see the part it is about.

## See it on a breadboard

Above the drawing, choose **Schematic**, **Both** or **3D breadboard**. Anu puts the parts and wires on the breadboard by itself. Each wire there is one that your schematic asks for.

- Drag to turn the view, use the wheel to zoom. A part you pick is picked in both views.
- Drag a part to other holes if you like. Anu moves the wires with it, and says so when the place cannot work. **Tidy up** puts everything back.
- **Building it for real?** The rails run the whole length here. If yours have a gap in the middle, bridge it with a wire. For ready-made modules, trust the letters printed on yours: sellers change the order of the pins.

**The oscilloscope** draws a voltage over time. Point at a pin or wire and press `1` or `2` to clip a channel on it.

## Your first program

1. Open **Learn** and take **Blink an LED**, or place an Arduino Uno and wire it.
2. The first time, Anu asks to get the build tools (about 32 MB), and then the pack for Arduino boards (about 48 MB). This needs the internet once.
3. Press the green **Run**. Anu builds the program, starts it on the board in your circuit, and the LED blinks.
4. Open **Code** to read and change the program. `F5` does the same as Run.

**Python without any download:** take the Pico example under **Learn**. The virtual Pico and ESP32 run MicroPython, which is inside Anu.

- **Mistakes** are listed under **Result** in plain words. Click one to go to its line. Mend the first one first.
- **Serial monitor:** what the program prints with `Serial.println()`. You can also send text to it, and **Plot** draws numbers as curves.
- **Pin names from the circuit:** Anu writes a file `pins.h`, so you can write `LED1_PIN` in place of a number.

## Look inside a running program

**Debug** runs the program and lets you stop it, to see what it is doing. The circuit stops with it, so the LEDs and voltages stay as they were at that moment.

1. Click left of a line number, or press `F9`. A red dot marks the line where the program will stop.
2. Press **Debug** (`Ctrl+F5`). The program runs up to that line, and the line is marked.
3. The panel on the right shows your variables. What changed since the last stop is marked.
4. Go on: `F10` to the next line, `F11` into a function, `Shift+F11` out of it, `F5` on to the next stop.

This works for Arduino programs on the virtual Uno and Nano, not on a real board. The red dots are not saved with the project.

## Languages and boards

| Language | On a virtual board | On a real board (not tried yet) |
|---|---|---|
| Arduino C++ | Uno, Nano, Mega, Pico | Those, and ESP32, ESP8266 and STM32 boards once their pack is installed |
| C++ in `main.cpp`, with your own `main()` on an AVR chip | Uno, Nano, Mega | Arduino boards with an AVR chip, Pico |
| C, assembly | Uno, Nano, Mega | Arduino boards with an AVR chip |
| MicroPython | Pico, ESP32 | Pico, ESP32 and ESP8266 boards. Anu can put MicroPython on them first |
| Rust | Not yet | Not yet |

## The Library: boards, chips and parts in 3D

**Library** shows 23 boards and every part from all sides. Click a pin on the model or in the table to see what it does, how much it can take, and where the facts come from. **Pinout** is the flat drawing. **Put it in my circuit** takes it to your page. When a board is in your circuit, you also see the voltage and the current of its pins.

Each board says what Anu can do with it: **Runs programs**, **Wiring only** (it feeds the circuit, but no program runs on it) or **Information only**.

## Ask a question

**Ask** answers questions such as "resistor for a red LED at 9 V", "what does pin A4 do on the Nano" or "what is wrong with my circuit". It calculates, or looks it up in Anu's own data, and shows the steps and the source. When it does not know, it says so. It is not an AI model and it sends nothing anywhere.

## A real board

> These steps have not been tried with a real board yet. If something goes wrong, please [open an issue](https://github.com/SharmaJi-1907/emb3d-circuit-lab/issues/new/choose).

1. Plug the board in. Choose the board and its port at the top of **Code**.
2. **Upload** (`Ctrl+U`) puts the program on it. Do not unplug it meanwhile.
3. If it fails, **Check the connection** goes through the cable, the permission, the port, the chip and the board you chose, and says what it found.

## Saving

A project is an ordinary folder. **Save** (`Ctrl+S`) writes it, and you can copy or send it like any folder. After a crash Anu gives your unsaved work back.

When you build a project that somebody else made, Anu asks whether you trust them. Building runs programs on your computer, so say yes only if you know where it comes from.

## Useful keys

| Key | What it does |
|---|---|
| `Ctrl+K` | Find any part or command |
| `?` | All shortcuts |
| `P` · `W` · `R` · `M` | Run or stop · draw a wire · turn · mirror |
| `N` | Go to the next pin (the whole circuit works without a mouse) |
| `F` | Show everything |
| `L` | The circuit as text |
| `Ctrl+Z` · `Ctrl+Shift+Z` | Undo · redo |
| `Ctrl+B` · `F5` · `Shift+F5` | Build · run · stop |
| `F9` · `Ctrl+F5` | Stop at this line · debug |
| `F10` · `F11` · `Shift+F11` | Next line · into a function · out of it |

## What Anu cannot do yet

- Build or run Rust.
- Run Arduino C++ on the virtual ESP32, or use its Wi-Fi. MicroPython works.
- Run programs on the other virtual boards (ESP8266, STM32, Pico 2 and more).
- Keep two boards with different programs in one project.
- Show a circuit on perfboard, or on a small breadboard.
- Run very fast switching (PWM of 20 kHz and more) at full speed. It says so, and the values stay right.
- Run on Windows. It is planned.

Known problems are in [KNOWN_ISSUES.md](../KNOWN_ISSUES.md), and plans in the [roadmap](../ROADMAP.md).
