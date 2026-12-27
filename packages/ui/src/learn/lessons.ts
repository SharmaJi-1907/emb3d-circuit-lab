// What each example teaches, and how hard it is. One entry for every example in `app/examples.ts`: a test checks that.

export type Level = 'First steps' | 'Next steps' | 'With code';

export interface Lesson {
  readonly level: Level;
  /** Ends the sentence "You learn: …". */
  readonly learn: string;
  /** One thing to change and watch. A whole sentence. */
  readonly try?: string;
}

export const LESSONS: Readonly<Record<string, Lesson>> = {
  led: { level: 'First steps', learn: 'a circuit is a closed ring, and why an LED needs a resistor in front of it.' },
  divider: { level: 'First steps', learn: 'how two resistors in a row share a voltage, and how to measure it with the two clips.' },
  charging: { level: 'First steps', learn: 'a capacitor fills fast at first and then ever more slowly. Resistance × capacitance sets the time.' },
  button: { level: 'First steps', learn: 'a push button closes the ring only while you hold it.' },
  coil: { level: 'Next steps', learn: 'a coil resists every change of its current, so a square wave comes out with round edges.' },
  rectifier: { level: 'Next steps', learn: 'a diode lets current through one way only, and a capacitor fills the gaps between the peaks.' },
  zener: { level: 'Next steps', learn: 'a Zener diode, put in backwards, holds its voltage while the resistor takes up the rest.' },
  transistor: { level: 'Next steps', learn: 'a small current into the base lets a much larger one flow through the LED.' },
  amplifier: { level: 'Next steps', learn: 'two resistors set how much an op-amp amplifies: 1 + 100 kΩ ÷ 10 kΩ = 11.' },
  blinker: { level: 'Next steps', learn: 'two resistors and a capacitor set how fast a 555 timer switches.' },
  motor: { level: 'Next steps', learn: 'a MOSFET switches 12 V with a 5 V signal, and why a coil needs a diode across it.' },
  wave: { level: 'Next steps', learn: 'a resistor and a capacitor let slow changes through and flatten fast ones.' },
  'uno-blink': { level: 'With code', learn: 'setup() and loop(), and switching a pin with pinMode, digitalWrite and delay.' },
  'uno-knob': { level: 'With code', learn: 'analogRead turns a voltage into 0 to 1023, analogWrite dims an LED, and Serial.println shows the numbers.' },
  'uno-button': { level: 'With code', learn: 'digitalRead with INPUT_PULLUP: the pin is HIGH until the button joins it to ground.' },
  night: { level: 'Next steps', learn: 'a light sensor changes its resistance, so the voltage at the transistor rises as it gets dark.', try: 'Click the light sensor and set its light to 200 lux: the LED goes out.' },
  memory: { level: 'Next steps', learn: 'two NAND gates that feed each other remember one bit. The fast memory in a computer works the same way.', try: 'Press the lower button and let go: the LED stays on. The upper button turns it off.' },
  counter: { level: 'Next steps', learn: 'how four LEDs show the numbers 0 to 15 in binary: they stand for 1, 2, 4 and 8.', try: 'Make the 33 kΩ resistor smaller, and it counts faster.' },
  'uno-traffic': { level: 'With code', learn: 'a function of your own, show(), keeps a program short: each light is one line.', try: 'Let red and yellow light up together before green, as in many countries.' },
  'uno-digit': { level: 'With code', learn: 'a table in the program says which of the seven LEDs make each digit.', try: 'Add the letters A to F to the table and count on to 15.' },
  'uno-chaser': { level: 'With code', learn: 'a shift register gives you eight outputs for a few pins, and shiftOut sends it a whole byte.', try: 'Change show(1 << i) to show(3 << i): now two lights run side by side.' },
  'uno-distance': { level: 'With code', learn: 'pulseIn measures how long a pin stays HIGH, and time × speed of sound gives the distance.', try: 'Open the serial monitor, click the sensor and change its distance while it runs.' },
  'uno-lcd': { level: 'With code', learn: 'turning a voltage into degrees, and talking to a display over the two wires of I2C.', try: 'Click the sensor, change its temperature, and watch the display.' },
  'uno-servo': { level: 'With code', learn: 'the length of a pulse tells a servo where to turn, and map() turns one range of numbers into another.', try: 'Swap 544 and 2400 in the program: the arm turns the other way.' },
  'uno-strip': { level: 'With code', learn: 'many colour LEDs share one wire, because each takes its own colour and passes on the rest.', try: 'Change start += 2 to start += 8 and the rainbow runs four times as fast.' },
  'uno-oled': { level: 'With code', learn: 'a picture is made of bits: each 1 in the table of digits is a lit square.', try: 'Change the pattern of a digit in the table, and draw something of your own.' },
  'pico-blink': { level: 'With code', learn: 'MicroPython needs no building: the Pico reads your lines and does them at once.', try: 'Change both the pin in the program and the wire to GP17.' },
  'pico-knob': { level: 'With code', learn: 'read_u16 turns a voltage into 0 to 65535, and duty_u16 takes the same range for the brightness.', try: 'Use 65535 - turned, and the knob works the other way round.' },
};
