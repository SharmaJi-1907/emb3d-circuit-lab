# Check Anu yourself

A list to go through by hand, for the owner and for testers. The numbers were read from the running app on 2026-12-27. The whole list takes about 45 minutes; parts 1 to 4 take about 20.

**Start:** `npm run anu` in the project folder, or open the AppImage. How to use each screen is in [USING_ANU.md](USING_ANU.md).

**Found something wrong?** Write down the example or part, what you did, what you expected and what you saw. A screenshot helps. It goes into [BUGS.md](../tracking/BUGS.md).

## 1. Circuits (5 minutes)

- [ ] **Learn → Light an LED → Open**, then the green **Run**. The LED glows. The wires say 9.00 V before the resistor and 1.82 V after it.
- [ ] Click the resistor and change **Resistance** to `10`. **Warnings** says that the LED gets too much current and would burn out.
- [ ] Press `Ctrl+Z`. The resistor is 470 Ω again and the warning goes away.
- [ ] **Learn → Share a voltage**, **Run**. The oscilloscope shows 9.00 V on channel 1 and 6.19 V on channel 2.
- [ ] Build the LED circuit yourself: a battery, a resistor, an LED and a ground. It behaves like the example.

## 2. The 3D breadboard (5 minutes)

- [ ] **Learn → Running light**, **Run**, then **Both**. One light runs up and down, at the same place in the drawing and in 3D.
- [ ] Drag to turn the view, and use the wheel to zoom.
- [ ] Follow three wires in 3D from end to end. Each joins the same pins as in the drawing.
- [ ] Drag a part to other holes. Its wires follow, and the circuit still works. **Tidy up** puts it back.
- [ ] **Learn → Thermometer with a display**, **3D breadboard**, **Run**. The display says "Hello!" and about 22 °C.

## 3. Programs (10 minutes)

The first Arduino program needs the internet once, for the build tools and the board pack. Anu asks first.

- [ ] **Learn → Dim an LED with a knob**, **Run**, then **Code**. The serial monitor prints about 307. Turn the knob in the circuit: the number and the light change.
- [ ] Take away one `;` in the program and press `F5`. Anu names the line and says what is missing. Put it back.
- [ ] **Learn → Measure a distance**, **Run**. The serial monitor prints 29 or 30 cm. Click the sensor and change its distance.
- [ ] **Learn → Blink in Python**, **Run**. It works without any download. Then write `print(x)` in the last line and press `F5`: Anu names the line and says that `x` is not known.
- [ ] **Debug:** open **Blink an LED**, click left of a line in `loop()`, and press **Debug**. The program stops at that line. `F10` goes on to the next one.

## 4. The Library (5 minutes)

- [ ] Search `74HC595`. The chip shows its 16 pins with names, 2 to 6 V supply and 35 mA for one output.
- [ ] Open three boards you know. Compare their pins with your own board or its maker's drawing.
- [ ] Look at **Pins**, **Values**, **Symbol** and **Sources** for one chip and one sensor.
- [ ] **Put it in my circuit** takes the part to your page.

## 5. Everyday use (5 minutes)

- [ ] Save a project (`Ctrl+S`), close Anu, open it again and open the project. Everything is as it was.
- [ ] Change something and close Anu. It asks whether to save.
- [ ] Switch between dark and light. Everything stays readable.
- [ ] **Ask:** "resistor for a red LED at 9 V". The answer is 390 Ω, with the sum.

## 6. A real board (when you have one)

> Nobody has done this yet, so this part matters most. Use a board that you could spare.

- [ ] Plug in an Uno or a Nano with nothing wired to it. Its port appears at the top of **Code**.
- [ ] If not, **Check** says why, and what to do.
- [ ] Upload **Blink an LED**. The program is on pin 13, so the small light on the board blinks.
- [ ] Open the serial monitor for the real board with **Dim an LED with a knob**. Numbers arrive.
- [ ] Build one example on a real breadboard from the 3D picture. Check the wires before you plug in the USB cable.

## Known limits

These are not mistakes: no Rust, no perfboard, only MicroPython on the virtual ESP32, and 17 boards that run no program. The known bugs are in [BUGS.md](../tracking/BUGS.md).
