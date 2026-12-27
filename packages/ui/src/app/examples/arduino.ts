// Circuits with an Arduino Uno and its program. A test runs each of these programs, built by the real compiler.
import type { Example } from './example.ts';

/** A board on USB: its ground pin on the ground sign at its left, as every example with a board has it. */
const BOARD = {
  parts: { uno: { type: 'arduino-uno', at: { x: 0, y: 0 } }, ground: { type: 'ground', at: { x: -9, y: 0 } } },
  wires: [['ground.gnd', 'uno.gnd2']],
} as const;

/** A resistor and an LED from a pin of the board at 5,`y` to a ground sign of their own. 220 Ω keeps the pin at 13 mA, below the 20 mA it is made for. */
const lamp = (pin: string, y: number): Pick<Example, 'parts' | 'wires'> => ({
  parts: {
    resistor: { type: 'resistor', at: { x: 9, y }, props: { ohms: 220 } },
    led: { type: 'led', at: { x: 14, y } },
    ledground: { type: 'ground', at: { x: 18, y: y + 2 } },
  },
  wires: [
    [`uno.${pin}`, 'resistor.1'],
    ['resistor.2', 'led.a'],
    ['led.k', 'ledground.gnd', { x: 18, y }],
  ],
});

export const WITH_ARDUINO: readonly Example[] = [
  {
    id: 'uno-blink',
    group: 'arduino',
    name: 'Blink an LED',
    about: 'A program switches pin 13 on and off.',
    parts: { ...BOARD.parts, ...lamp('d13', -6).parts },
    wires: [...BOARD.wires, ...lamp('d13', -6).wires],
    code: `// Blink: the LED on pin 13 goes on and off, once a second.
// The small light "L" on the board is on pin 13 too, so it blinks along.

const int LED = 13;

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  digitalWrite(LED, HIGH);  // on
  delay(500);               // wait half a second
  digitalWrite(LED, LOW);   // off
  delay(500);
}
`,
  },
  {
    id: 'uno-knob',
    group: 'arduino',
    name: 'Dim an LED with a knob',
    about: 'The program reads a knob and sets the brightness.',
    parts: { ...BOARD.parts, ...lamp('d9', -2).parts, knob: { type: 'potentiometer', at: { x: -13, y: 3 }, turn: 1, props: { position: 30 } } },
    wires: [
      ...BOARD.wires,
      ...lamp('d9', -2).wires,
      ['knob.w', 'uno.a0'],
      ['knob.1', 'ground.gnd', { x: -13, y: 0 }],
      ['knob.2', 'uno.5v', { x: -16, y: 5 }, { x: -16, y: -2 }],
    ],
    code: `// A knob that dims an LED.
// The knob gives pin A0 a voltage from 0 to 5 V. The program reads it as a number
// from 0 to 1023 and makes the LED on pin 9 as bright as the knob is turned up.

const int KNOB = A0;
const int LED = 9;

void setup() {
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int turned = analogRead(KNOB);  // 0 to 1023
  analogWrite(LED, turned / 4);   // 0 to 255
  Serial.println(turned);         // read it in the serial monitor, or plot it
  delay(50);
}
`,
  },
  {
    id: 'uno-button',
    group: 'arduino',
    name: 'Read a button',
    about: 'The program lights the LED while the button is held.',
    parts: { ...BOARD.parts, ...lamp('d8', -1).parts, button: { type: 'push-button', at: { x: 10, y: 6 } }, buttonground: { type: 'ground', at: { x: 14, y: 8 } } },
    wires: [...BOARD.wires, ...lamp('d8', -1).wires, ['uno.d2', 'button.1'], ['button.2', 'buttonground.gnd', { x: 14, y: 6 }]],
    code: `// A button that switches an LED.
// The button joins pin 2 to ground while it is held down.
// INPUT_PULLUP keeps the pin HIGH while nobody presses it.

const int BUTTON = 2;
const int LED = 8;

void setup() {
  pinMode(BUTTON, INPUT_PULLUP);
  pinMode(LED, OUTPUT);
}

void loop() {
  bool held = digitalRead(BUTTON) == LOW;
  digitalWrite(LED, held ? HIGH : LOW);
}
`,
  },
  {
    id: 'uno-traffic',
    group: 'arduino',
    name: 'Traffic light',
    about: 'Three LEDs take turns: red, green, yellow.',
    parts: {
      ...BOARD.parts,
      rred: { type: 'resistor', at: { x: 9, y: -4 }, props: { ohms: 220 } },
      ryellow: { type: 'resistor', at: { x: 9, y: 1 }, props: { ohms: 220 } },
      rgreen: { type: 'resistor', at: { x: 9, y: 6 }, props: { ohms: 220 } },
      red: { type: 'led', at: { x: 14, y: -4 } },
      yellow: { type: 'led', at: { x: 14, y: 1 }, props: { colour: 'yellow' } },
      green: { type: 'led', at: { x: 14, y: 6 }, props: { colour: 'green' } },
      ledground: { type: 'ground', at: { x: 16, y: 8 } },
    },
    wires: [
      ...BOARD.wires,
      ['uno.d11', 'rred.1'],
      ['uno.d7', 'ryellow.1'],
      ['uno.d2', 'rgreen.1'],
      ['rred.2', 'red.a'],
      ['ryellow.2', 'yellow.a'],
      ['rgreen.2', 'green.a'],
      ['red.k', 'yellow.k'],
      ['yellow.k', 'green.k'],
      ['green.k', 'ledground.gnd'],
    ],
    code: `// A traffic light: red, then green, then a short yellow, and again.

const int RED = 11;
const int YELLOW = 7;
const int GREEN = 2;

// Lights one LED for some seconds. The others are off.
void show(int led, int seconds) {
  digitalWrite(led, HIGH);
  delay(seconds * 1000);
  digitalWrite(led, LOW);
}

void setup() {
  pinMode(RED, OUTPUT);
  pinMode(YELLOW, OUTPUT);
  pinMode(GREEN, OUTPUT);
}

void loop() {
  show(RED, 3);
  show(GREEN, 3);
  show(YELLOW, 1);
}
`,
  },
];
