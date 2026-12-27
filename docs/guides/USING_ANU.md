# Using Anu

For anyone who opens Anu for the first time. No experience needed.

**Start it:** `npm run anu` in the project folder, or the installed app. Anu works without the internet. Only two things download something, and Anu asks first: the build tools and board packs.

## Your first circuit (2 minutes)

1. On the start page, under **Basics**, click the LED example. Or place parts yourself: click a part in the list, then click on the page.
2. Join two pins: click the first pin, then the second. A wire goes between them.
3. Switch on **Power** (`P`). The wires take the colour of their voltage, dots show the current, and the LED glows.
4. Click a part. The panel on the right shows its values, and what it measures now.
5. Change the resistor while the power is on, and watch the current follow.

**Warnings** at the lower right say in plain words what is wrong, for example a missing resistor or a short circuit. Click one to see the part it is about.

**The oscilloscope** draws a voltage over time. Point at a pin or wire and press `1` or `2` to clip a channel on it.

## Your first program

1. Take the example **Blink an LED** under **With an Arduino**, or place an Arduino Uno and wire it.
2. Open **Code**. The program is in the editor.
3. The first time, Anu asks to get the build tools (about 32 MB), and then the pack for Arduino boards (about 48 MB). This needs the internet once.
4. Press **Run** (`F5`). Anu builds the program and starts it on the board in your circuit.
5. Go back to **Circuit**, and see the LED blink.

- **Mistakes** are listed under **Result** in plain words. Click one to go to its line. Mend the first one first.
- **Serial monitor:** what the program prints with `Serial.println()`. You can also send text to it, and **Plot** draws numbers as curves.
- **Pin names from the circuit:** Anu writes a file `pins.h`, so you can write `LED1_PIN` in place of a number.

## Look inside a running program

**Debug** runs the program and lets you stop it, to see what it is doing. The circuit stops with it, so the LEDs and voltages stay as they were at that moment.

1. Click left of a line number, or press `F9`. A red dot marks the line where the program will stop.
2. Press **Debug** (`Ctrl+F5`). The program runs up to that line, and the line is marked.
3. The panel on the right shows your variables. What changed since the last stop is marked.
4. Go on: `F10` to the next line, `F11` into a function, `Shift+F11` out of it, `F5` on to the next stop.

This works for programs on the virtual Uno and Nano, not on a real board. The red dots are not saved with the project.

## The boards in 3D

**3D Boards** shows the Uno, the Nano and an ESP32 board from every side. Click a pin on the board or in the table to see what it can do, how much it can take, and where the facts come from. When the board is in your circuit, you also see the voltage and the current of the pin.

Programs do not run on the virtual ESP32 yet. Its screen is for information.

## Ask a question

**Ask** answers questions such as "resistor for a red LED at 9 V", "what does pin A4 do on the Nano" or "what is wrong with my circuit". It calculates, or looks it up in Anu's own data, and shows the steps and the source. When it does not know, it says so. It is not an AI model and it sends nothing anywhere.

## A real board

> These steps have not been tried with a real board yet. If something goes wrong, please report it.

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
| `P` · `W` · `R` · `M` | Power · draw a wire · turn · mirror |
| `N` | Go to the next pin (the whole circuit works without a mouse) |
| `F` | Show everything |
| `L` | The circuit as text |
| `Ctrl+Z` · `Ctrl+Shift+Z` | Undo · redo |
| `Ctrl+B` · `F5` · `Shift+F5` | Build · run · stop |
| `F9` · `Ctrl+F5` | Stop at this line · debug |
| `F10` · `F11` · `Shift+F11` | Next line · into a function · out of it |

## What Anu cannot do yet

- Run programs on a virtual ESP32, Mega or Pico. The Uno and Nano work.
- Keep two boards with different programs in one project.
- Run very fast switching (PWM of 20 kHz and more) at full speed. It says so, and the values stay right.
- Run on Windows.
