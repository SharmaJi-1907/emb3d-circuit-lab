// An Arduino Uno with chips, displays, sensors and motors. No program needs a library that has to be fetched first: the
// few lines that talk to each part are in the sketch, to be read.
import type { Example } from './example.ts';

/** A board on USB, with its ground sign at the top right, out of the way of what is joined at its left. */
const BOARD = {
  parts: { uno: { type: 'arduino-uno', at: { x: 0, y: 0 } }, ground: { type: 'ground', at: { x: 7, y: -7 } } },
  wires: [['uno.gnd3', 'ground.gnd']],
} as const;

export const WITH_ARDUINO_MODULES: readonly Example[] = [
  {
    id: 'uno-digit',
    group: 'arduino',
    name: 'Show a digit',
    about: 'Seven LEDs in the shape of an 8 count from 0 to 9.',
    parts: {
      uno: BOARD.parts.uno,
      ground: { type: 'ground', at: { x: -9, y: 0 } },
      ra: { type: 'resistor', at: { x: 13, y: -12 }, props: { ohms: 330 } },
      rb: { type: 'resistor', at: { x: 13, y: -8 }, props: { ohms: 330 } },
      rc: { type: 'resistor', at: { x: 13, y: -4 }, props: { ohms: 330 } },
      rd: { type: 'resistor', at: { x: 13, y: 0 }, props: { ohms: 330 } },
      re: { type: 'resistor', at: { x: 13, y: 4 }, props: { ohms: 330 } },
      rf: { type: 'resistor', at: { x: 13, y: 8 }, props: { ohms: 330 } },
      rg: { type: 'resistor', at: { x: 13, y: 12 }, props: { ohms: 330 } },
      digit: { type: 'seven-segment', at: { x: 25, y: 0 } },
      digitground: { type: 'ground', at: { x: 30, y: 2 } },
    },
    wires: [
      ['ground.gnd', 'uno.gnd2'],
      ['uno.d9', 'ra.1', { x: 6, y: -2 }, { x: 6, y: -12 }],
      ['ra.2', 'digit.a', { x: 20, y: -12 }, { x: 20, y: -4 }],
      ['uno.d7', 'rb.1', { x: 7, y: 1 }, { x: 7, y: -8 }],
      ['rb.2', 'digit.b', { x: 19, y: -8 }, { x: 19, y: -3 }],
      ['uno.d6', 'rc.1', { x: 8, y: 2 }, { x: 8, y: -4 }],
      ['rc.2', 'digit.c', { x: 18, y: -4 }, { x: 18, y: -2 }],
      ['uno.d5', 'rd.1', { x: 9, y: 3 }, { x: 9, y: 0 }],
      ['rd.2', 'digit.d', { x: 17, y: 0 }, { x: 17, y: -1 }],
      ['uno.d4', 're.1'],
      ['re.2', 'digit.e', { x: 18, y: 4 }, { x: 18, y: 0 }],
      ['uno.d3', 'rf.1', { x: 8, y: 5 }, { x: 8, y: 8 }],
      ['rf.2', 'digit.f', { x: 19, y: 8 }, { x: 19, y: 1 }],
      ['uno.d2', 'rg.1', { x: 7, y: 6 }, { x: 7, y: 12 }],
      ['rg.2', 'digit.g', { x: 20, y: 12 }, { x: 20, y: 2 }],
      ['digit.com1', 'digit.com2'],
      ['digit.com2', 'digitground.gnd', { x: 30, y: 0 }],
    ],
    open: ['digit.dp'],
    code: `// Counts from 0 to 9 on a 7-segment display.
// Each of its seven LEDs, a to g, has a pin and a resistor of its own.

//                  a  b  c  d  e  f  g
const int PINS[] = {9, 7, 6, 5, 4, 3, 2};

// Which of them are lit for each digit: 1 is on.
const byte DIGITS[] = {
//  abcdefg
  0b1111110,  // 0
  0b0110000,  // 1
  0b1101101,  // 2
  0b1111001,  // 3
  0b0110011,  // 4
  0b1011011,  // 5
  0b1011111,  // 6
  0b1110000,  // 7
  0b1111111,  // 8
  0b1111011,  // 9
};

void show(int digit) {
  for (int i = 0; i < 7; i++) {
    digitalWrite(PINS[i], bitRead(DIGITS[digit], 6 - i));
  }
}

void setup() {
  for (int pin : PINS) pinMode(pin, OUTPUT);
}

void loop() {
  for (int digit = 0; digit <= 9; digit++) {
    show(digit);
    delay(700);
  }
}
`,
  },
  {
    id: 'uno-chaser',
    group: 'arduino',
    name: 'Running light',
    about: 'A shift register works eight LEDs with four pins of the board.',
    parts: {
      ...BOARD.parts,
      register: { type: '74hc595', at: { x: 17, y: -4 }, mirror: true },
      chipground: { type: 'ground', at: { x: 21, y: 2 } },
      bar: { type: 'bargraph', at: { x: 28, y: -4 } },
      network: { type: 'resistor-network', at: { x: 36, y: -5 }, turn: 1, props: { ohms: 470 } },
      barground: { type: 'ground', at: { x: 40, y: -9 } },
    },
    wires: [
      ...BOARD.wires,
      ['uno.d12', 'register.ser'],
      ['uno.d11', 'register.oe'],
      ['uno.d10', 'register.rclk'],
      ['uno.d9', 'register.srclk'],
      ['uno.5v', 'register.vcc', { x: -7, y: -2 }, { x: -7, y: -12 }, { x: 11, y: -12 }, { x: 11, y: -7 }],
      ['uno.5v', 'register.srclr', { x: -7, y: -2 }, { x: -7, y: 11 }, { x: 11, y: 11 }, { x: 11, y: -1 }],
      ['register.gnd', 'chipground.gnd'],
      ['register.qa', 'bar.a1', { x: 12, y: -6 }, { x: 12, y: -10 }, { x: 23, y: -10 }, { x: 23, y: -8 }],
      ['register.qb', 'bar.a2'],
      ['register.qc', 'bar.a3'],
      ['register.qd', 'bar.a4'],
      ['register.qe', 'bar.a5'],
      ['register.qf', 'bar.a6'],
      ['register.qg', 'bar.a7'],
      ['register.qh', 'bar.a8'],
      ['bar.k1', 'network.r1'],
      ['bar.k2', 'network.r2'],
      ['bar.k3', 'network.r3'],
      ['bar.k4', 'network.r4'],
      ['bar.k5', 'network.r5'],
      ['bar.k6', 'network.r6'],
      ['bar.k7', 'network.r7'],
      ['bar.k8', 'network.r8'],
      ['network.com', 'barground.gnd'],
    ],
    open: ["register.qh'", 'bar.a9', 'bar.a10', 'bar.k9', 'bar.k10'],
    code: `// A light that runs up and down a bar of eight LEDs.
// The 74HC595 takes the eight bits one after the other on one pin, and shows them all at once.

const int DATA = 12;   // the next bit
const int SHOW = 11;   // LOW: the chip's outputs are on
const int STORE = 10;  // a pulse here shows the eight bits
const int CLOCK = 9;   // a pulse here takes one bit in

void show(byte lights) {
  shiftOut(DATA, CLOCK, MSBFIRST, lights);
  digitalWrite(STORE, HIGH);
  digitalWrite(STORE, LOW);
}

void setup() {
  pinMode(DATA, OUTPUT);
  pinMode(STORE, OUTPUT);
  pinMode(CLOCK, OUTPUT);
  show(0);
  pinMode(SHOW, OUTPUT);
  digitalWrite(SHOW, LOW);
}

void loop() {
  for (int i = 0; i < 7; i++) {  // up
    show(1 << i);
    delay(100);
  }
  for (int i = 7; i > 0; i--) {  // and down
    show(1 << i);
    delay(100);
  }
}
`,
  },
  {
    id: 'uno-distance',
    group: 'arduino',
    name: 'Measure a distance',
    about: 'An ultrasonic sensor sends a click and times its echo.',
    parts: {
      ...BOARD.parts,
      sensor: { type: 'hc-sr04', at: { x: 17, y: -3 }, props: { distance: 30 } },
      sensorground: { type: 'ground', at: { x: 11, y: 1 } },
    },
    wires: [
      ...BOARD.wires,
      ['uno.5v', 'sensor.vcc', { x: -7, y: -2 }, { x: -7, y: -12 }, { x: 11, y: -12 }, { x: 11, y: -4 }],
      ['uno.d10', 'sensor.trig'],
      ['uno.d9', 'sensor.echo'],
      ['sensor.gnd', 'sensorground.gnd', { x: 11, y: -1 }],
    ],
    code: `// Measures how far away something is, and writes it in the serial monitor.
// The sensor sends out a sound too high to hear. Its echo comes back sooner from something near.

const int TRIG = 10;  // a short pulse here: "send!"
const int ECHO = 9;   // HIGH for as long as the sound was on its way

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  Serial.begin(9600);
}

void loop() {
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);

  long time = pulseIn(ECHO, HIGH, 30000);  // microseconds, or 0 when no echo came
  if (time == 0) {
    Serial.println("nothing near");
  } else {
    Serial.print(time / 58);  // there and back, sound needs 58 microseconds for a centimetre
    Serial.println(" cm");
  }
  delay(250);
}
`,
  },
  {
    id: 'uno-lcd',
    group: 'arduino',
    name: 'Thermometer with a display',
    about: 'A sensor gives a voltage, and the display says how warm it is.',
    parts: {
      ...BOARD.parts,
      sensor: { type: 'tmp36', at: { x: -19, y: -4 }, mirror: true },
      sensorground: { type: 'ground', at: { x: -14, y: -2 } },
      display: { type: 'lcd-1602-i2c', at: { x: -16, y: 6 }, mirror: true },
    },
    wires: [
      ...BOARD.wires,
      ['uno.5v', 'sensor.vcc', { x: -7, y: -2 }, { x: -7, y: -5 }],
      ['sensor.gnd', 'sensorground.gnd', { x: -14, y: -3 }],
      ['sensor.out', 'uno.a0', { x: -9, y: -4 }, { x: -9, y: 3 }],
      ['uno.5v', 'display.vcc', { x: -7, y: -2 }, { x: -7, y: 6 }],
      ['uno.gnd1', 'display.gnd', { x: -8, y: -1 }, { x: -8, y: 5 }],
      ['uno.a4', 'display.sda'],
      ['uno.a5', 'display.scl'],
    ],
    code: `// Writes the temperature on a display with two lines of 16 letters.
// The display listens on two wires, SDA and SCL. This way of talking is called I2C.
#include <Wire.h>

const int SENSOR = A0;
const int DISPLAY_ADDRESS = 0x27;

// The display takes a byte in two halves, each with a short pulse on its E pin.
void half(byte bits) {
  Wire.beginTransmission(DISPLAY_ADDRESS);
  Wire.write(bits | 0b1100);  // its light is on, E is HIGH
  Wire.write(bits | 0b1000);  // E is LOW again
  Wire.endTransmission();
}
void send(byte value, bool letter) {
  half((value & 0xF0) | letter);
  half((value << 4) | letter);
}
void write(const char *text) {
  while (*text) send(*text++, true);
}
void goTo(int line) {
  send(line == 0 ? 0x80 : 0xC0, false);
}

void setup() {
  Wire.begin();
  delay(50);  // the display needs a moment after power-on
  half(0x30);
  delay(5);
  half(0x30);
  delay(1);
  half(0x30);
  half(0x20);         // from now on, half a byte at a time
  send(0x28, false);  // two lines
  send(0x0C, false);  // on, without a cursor
  send(0x01, false);  // empty
  delay(2);
  write("Hello!");
}

void loop() {
  // The sensor gives 0.5 V at 0 degrees, and 0.01 V more for each degree.
  float volts = analogRead(SENSOR) * 5.0 / 1024;
  float degrees = (volts - 0.5) * 100;

  char number[8];
  dtostrf(degrees, 5, 1, number);  // the number as text, with one decimal
  goTo(1);
  write(number);
  send(0xDF, true);  // the degree sign of this display
  write("C  ");
  delay(500);
}
`,
  },
  {
    id: 'uno-servo',
    group: 'arduino',
    name: 'Turn a servo with a knob',
    about: 'The arm of the motor follows the knob.',
    parts: {
      ...BOARD.parts,
      knob: { type: 'potentiometer', at: { x: -13, y: 3 }, turn: 1, props: { position: 50 } },
      knobground: { type: 'ground', at: { x: -9, y: 0 } },
      servo: { type: 'servo', at: { x: 18, y: -3 } },
    },
    wires: [
      ...BOARD.wires,
      ['knob.w', 'uno.a0'],
      ['knob.1', 'knobground.gnd', { x: -13, y: 0 }],
      ['knobground.gnd', 'uno.gnd2'],
      ['knob.2', 'uno.5v', { x: -16, y: 5 }, { x: -16, y: -2 }],
      ['uno.5v', 'servo.vcc', { x: -7, y: -2 }, { x: -7, y: -12 }, { x: 11, y: -12 }, { x: 11, y: -3 }],
      ['servo.gnd', 'ground.gnd', { x: 12, y: -4 }, { x: 12, y: -7 }],
      ['uno.d9', 'servo.signal'],
    ],
    code: `// A servo motor that follows a knob.
// The motor gets a short pulse 50 times a second. How long the pulse is says where to turn:
// 544 microseconds is 0 degrees, 2400 microseconds is 180 degrees.

const int KNOB = A0;
const int SERVO = 9;

int length = 1472;  // of the pulse, in microseconds: the middle

void setup() {
  pinMode(SERVO, OUTPUT);
}

void loop() {
  digitalWrite(SERVO, HIGH);
  delayMicroseconds(length);
  digitalWrite(SERVO, LOW);

  // Worked out between two pulses, so that it does not make a pulse longer.
  int turned = analogRead(KNOB);             // 0 to 1023
  length = map(turned, 0, 1023, 544, 2400);
  delay(18);
}
`,
  },
  {
    id: 'uno-strip',
    group: 'arduino',
    name: 'Rainbow on a strip',
    about: 'Eight colour LEDs get their colours through one wire.',
    parts: {
      ...BOARD.parts,
      strip: { type: 'pixel-strip', at: { x: 18, y: 2 } },
    },
    wires: [
      ...BOARD.wires,
      ['uno.d6', 'strip.din'],
      ['strip.gnd', 'ground.gnd', { x: 12, y: 1 }, { x: 12, y: -7 }],
      ['uno.5v', 'strip.vcc', { x: -7, y: -2 }, { x: -7, y: 11 }, { x: 12, y: 11 }, { x: 12, y: 3 }],
    ],
    open: ['strip.dout'],
    code: `// A rainbow that wanders along eight colour LEDs (WS2812, also called NeoPixel).
// Each LED takes the first colour that comes, and passes the others on to the next one.

const int LEDS = 8;
const int BRIGHT = 60;  // 0 to 255

// Sends one byte on pin 6. A long pulse is a 1 and a short one is a 0. A bit takes about
// a millionth of a second, too fast for digitalWrite, so this writes to the chip's own PORTD.
void send(byte value) {
  for (byte bit = 0x80; bit; bit >>= 1) {
    PORTD |= _BV(6);
    if (!(value & bit)) PORTD &= ~_BV(6);
    __asm__("nop\\nnop\\nnop\\nnop\\nnop\\nnop\\nnop\\nnop\\n");
    PORTD &= ~_BV(6);
  }
}

// A colour of the rainbow: 0 is red, 85 is green, 170 is blue, and 255 is nearly red again.
void sendColour(byte place) {
  byte third = place % 85 * 3;
  byte up = third * BRIGHT / 255;
  byte down = BRIGHT - up;
  byte red = 0, green = 0, blue = 0;
  if (place < 85) { red = down; green = up; }
  else if (place < 170) { green = down; blue = up; }
  else { blue = down; red = up; }
  send(green);  // these LEDs want green first
  send(red);
  send(blue);
}

void setup() {
  pinMode(6, OUTPUT);
}

void loop() {
  static byte start = 0;
  noInterrupts();  // nothing may come between the bits
  for (int i = 0; i < LEDS; i++) sendColour(start + i * 32);
  interrupts();
  start += 2;
  delay(20);  // after a rest, the LEDs show their colours
}
`,
  },
  {
    id: 'uno-oled',
    group: 'arduino',
    name: 'Count on a screen',
    about: 'Big numbers on a small screen with 128 × 64 dots.',
    parts: {
      ...BOARD.parts,
      screen: { type: 'oled-ssd1306', at: { x: -17, y: 6 }, mirror: true },
    },
    wires: [
      ...BOARD.wires,
      ['uno.5v', 'screen.vcc', { x: -7, y: -2 }, { x: -7, y: 6 }],
      ['uno.gnd1', 'screen.gnd', { x: -8, y: -1 }, { x: -8, y: 5 }],
      ['uno.a4', 'screen.sda', { x: -8, y: 7 }, { x: -8, y: 8 }],
      ['uno.a5', 'screen.scl', { x: -6, y: 8 }, { x: -6, y: 10 }, { x: -10, y: 10 }, { x: -10, y: 7 }],
    ],
    code: `// Counts seconds in big numbers on a small screen (OLED, SSD1306).
// The screen has 8 rows of 128 columns. Each byte is a column of 8 dots in one row.
#include <Wire.h>

const int SCREEN = 0x3C;

// The digits, five rows high and three squares wide: 1 is a lit square.
const byte DIGITS[10][5] = {
  {0b111, 0b101, 0b101, 0b101, 0b111},
  {0b010, 0b110, 0b010, 0b010, 0b111},
  {0b111, 0b001, 0b111, 0b100, 0b111},
  {0b111, 0b001, 0b111, 0b001, 0b111},
  {0b101, 0b101, 0b111, 0b001, 0b001},
  {0b111, 0b100, 0b111, 0b001, 0b111},
  {0b111, 0b100, 0b111, 0b101, 0b111},
  {0b111, 0b001, 0b001, 0b010, 0b010},
  {0b111, 0b101, 0b111, 0b101, 0b111},
  {0b111, 0b101, 0b111, 0b001, 0b111},
};

void command(byte value) {
  Wire.beginTransmission(SCREEN);
  Wire.write(0x00);  // what follows is a command
  Wire.write(value);
  Wire.endTransmission();
}

// Eight columns of one row: all lit, or all dark.
void block(bool lit) {
  Wire.beginTransmission(SCREEN);
  Wire.write(0x40);  // what follows are dots
  for (int i = 0; i < 8; i++) Wire.write(lit ? 0xFF : 0x00);
  Wire.endTransmission();
}

void goTo(int row, int column) {
  command(0xB0 | row);
  command(column & 0x0F);
  command(0x10 | column >> 4);
}

void showDigit(int digit, int column) {
  for (int row = 0; row < 5; row++) {
    goTo(row + 1, column);
    for (int bit = 2; bit >= 0; bit--) block(bitRead(DIGITS[digit][row], bit));
  }
}

void setup() {
  Wire.begin();
  command(0x8D);  // its own pump for the higher voltage that the dots need ...
  command(0x14);  // ... is on
  command(0xA1);  // the picture the right way round
  command(0xC8);
  for (int row = 0; row < 8; row++) {
    goTo(row, 0);
    for (int i = 0; i < 16; i++) block(false);
  }
  command(0xAF);  // on
}

void loop() {
  int seconds = millis() / 1000 % 100;
  showDigit(seconds / 10, 32);
  showDigit(seconds % 10, 72);
  delay(50);
}
`,
  },
];
