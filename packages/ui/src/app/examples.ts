// Small circuits to start from, as data. They are built with the same commands a user's own clicks give.
import type { Point, PropValue, Turn } from '@anu/contract';
import { MAIN_SKETCH, type Command } from '@anu/document';

type PinName = `${string}.${string}`;

/** The start page shows the examples in these groups, in this order. */
export const GROUPS = [
  ['basics', 'Basics'],
  ['parts', 'Parts at work'],
  ['arduino', 'With an Arduino'],
] as const;

export interface Example {
  readonly id: string;
  readonly group: (typeof GROUPS)[number][0];
  readonly name: string;
  readonly about: string;
  /** The program for the board in it: the text of its main file. */
  readonly code?: string;
  /** By their ids, which a project file can only keep in small letters and digits. */
  readonly parts: Readonly<Record<string, { type: string; at: Point; turn?: Turn; props?: Readonly<Record<string, PropValue>> }>>;
  readonly wires: readonly (readonly [from: PinName, to: PinName, ...bends: Point[]])[];
  readonly probes?: Readonly<Partial<Record<1 | 2, PinName>>>;
  /** The oscilloscope: seconds and volts for each square, and the channel and voltage (0 if not given) that hold the wave still. */
  readonly scope?: { readonly time: number; readonly volts: number; readonly trigger?: 1 | 2; readonly level?: number };
}

const CIRCUITS: readonly Example[] = [
  {
    id: 'led',
    group: 'basics',
    name: 'Light an LED',
    about: 'A battery, a resistor and an LED.',
    parts: {
      battery: { type: 'battery', at: { x: 0, y: 4 } },
      resistor: { type: 'resistor', at: { x: 5, y: 0 }, props: { ohms: 470 } },
      led: { type: 'led', at: { x: 10, y: 4 }, turn: 1 },
      ground: { type: 'ground', at: { x: 0, y: 9 } },
    },
    wires: [
      ['battery.plus', 'resistor.1', { x: 0, y: 0 }],
      ['resistor.2', 'led.a'],
      ['led.k', 'battery.minus', { x: 10, y: 8 }, { x: 0, y: 8 }],
      ['ground.gnd', 'battery.minus'],
    ],
  },
  {
    id: 'divider',
    group: 'basics',
    name: 'Share a voltage',
    about: 'Two resistors split 9 V into two parts.',
    parts: {
      battery: { type: 'battery', at: { x: 0, y: 5 } },
      top: { type: 'resistor', at: { x: 8, y: 3 }, turn: 1, props: { ohms: 1000 } },
      bottom: { type: 'resistor', at: { x: 8, y: 8 }, turn: 1, props: { ohms: 2200 } },
      ground: { type: 'ground', at: { x: 0, y: 12 } },
    },
    wires: [
      ['battery.plus', 'top.1', { x: 0, y: 0 }, { x: 8, y: 0 }],
      ['top.2', 'bottom.1'],
      ['bottom.2', 'battery.minus', { x: 8, y: 11 }, { x: 0, y: 11 }],
      ['ground.gnd', 'battery.minus'],
    ],
    probes: { 1: 'battery.plus', 2: 'bottom.1' },
  },
  {
    id: 'charging',
    group: 'basics',
    name: 'Fill a capacitor',
    about: 'Watch its voltage climb on the oscilloscope.',
    parts: {
      battery: { type: 'battery', at: { x: 0, y: 4 }, props: { volts: 5 } },
      resistor: { type: 'resistor', at: { x: 5, y: 0 }, props: { ohms: 10_000 } },
      capacitor: { type: 'capacitor', at: { x: 10, y: 4 }, turn: 1, props: { farads: 1e-4 } },
      ground: { type: 'ground', at: { x: 0, y: 9 } },
    },
    wires: [
      ['battery.plus', 'resistor.1', { x: 0, y: 0 }],
      ['resistor.2', 'capacitor.1'],
      ['capacitor.2', 'battery.minus', { x: 10, y: 8 }, { x: 0, y: 8 }],
      ['ground.gnd', 'battery.minus'],
    ],
    probes: { 1: 'battery.plus', 2: 'capacitor.1' },
    scope: { time: 0.5, volts: 2 },
  },
  {
    id: 'coil',
    group: 'parts',
    name: 'Slow down a current',
    about: 'A coil lets its current rise only slowly.',
    parts: {
      generator: { type: 'generator', at: { x: 0, y: 4 }, props: { wave: 'square', hz: 200, volts: 2.5, offset: 2.5 } },
      coil: { type: 'inductor', at: { x: 5, y: 0 }, props: { henries: 0.1, ohms: 10 } },
      resistor: { type: 'resistor', at: { x: 10, y: 4 }, turn: 1, props: { ohms: 100 } },
      ground: { type: 'ground', at: { x: 0, y: 9 } },
    },
    wires: [
      ['generator.out', 'coil.1', { x: 0, y: 0 }],
      ['coil.2', 'resistor.1', { x: 10, y: 0 }],
      ['resistor.2', 'generator.gnd', { x: 10, y: 8 }, { x: 0, y: 8 }],
      ['ground.gnd', 'generator.gnd'],
    ],
    probes: { 1: 'generator.out', 2: 'resistor.1' },
    scope: { time: 0.001, volts: 2, trigger: 1, level: 1 },
  },
  {
    id: 'rectifier',
    group: 'parts',
    name: 'Turn AC into DC',
    about: 'A diode and a capacitor make a steady voltage.',
    parts: {
      generator: { type: 'generator', at: { x: 0, y: 4 }, props: { hz: 50, volts: 10 } },
      diode: { type: '1n4007', at: { x: 5, y: 0 } },
      capacitor: { type: 'capacitor-polarised', at: { x: 10, y: 4 }, turn: 1, props: { farads: 1e-4 } },
      load: { type: 'resistor', at: { x: 14, y: 4 }, turn: 1, props: { ohms: 1000 } },
      ground: { type: 'ground', at: { x: 0, y: 9 } },
    },
    wires: [
      ['generator.out', 'diode.a', { x: 0, y: 0 }],
      ['diode.k', 'capacitor.plus', { x: 10, y: 0 }],
      ['capacitor.plus', 'load.1'],
      ['load.2', 'capacitor.minus'],
      ['capacitor.minus', 'generator.gnd', { x: 10, y: 8 }, { x: 0, y: 8 }],
      ['ground.gnd', 'generator.gnd'],
    ],
    probes: { 1: 'generator.out', 2: 'capacitor.plus' },
    scope: { time: 0.01, volts: 5, trigger: 1 },
  },
  {
    id: 'zener',
    group: 'parts',
    name: 'Hold a voltage',
    about: 'A Zener diode keeps 5 V, whatever the battery does.',
    parts: {
      battery: { type: 'battery', at: { x: 0, y: 4 } },
      resistor: { type: 'resistor', at: { x: 5, y: 0 }, props: { ohms: 100 } },
      zener: { type: 'zener-5v1', at: { x: 10, y: 4 }, turn: 3 },
      load: { type: 'resistor', at: { x: 14, y: 4 }, turn: 1, props: { ohms: 1000 } },
      ground: { type: 'ground', at: { x: 0, y: 9 } },
    },
    wires: [
      ['battery.plus', 'resistor.1', { x: 0, y: 0 }],
      ['resistor.2', 'zener.k', { x: 10, y: 0 }],
      ['zener.k', 'load.1'],
      ['load.2', 'zener.a'],
      ['zener.a', 'battery.minus', { x: 10, y: 8 }, { x: 0, y: 8 }],
      ['ground.gnd', 'battery.minus'],
    ],
    probes: { 1: 'battery.plus', 2: 'zener.k' },
  },
  {
    id: 'transistor',
    group: 'parts',
    name: 'Switch with a transistor',
    about: 'A tiny current from the button turns on a bigger one.',
    parts: {
      battery: { type: 'battery', at: { x: 0, y: 8 } },
      button: { type: 'push-button', at: { x: 4, y: 8 } },
      base: { type: 'resistor', at: { x: 9, y: 8 }, props: { ohms: 10_000 } },
      transistor: { type: '2n3904', at: { x: 14, y: 8 } },
      led: { type: 'led', at: { x: 15, y: 2 }, turn: 1 },
      resistor: { type: 'resistor', at: { x: 8, y: 0 }, props: { ohms: 470 } },
      ground: { type: 'ground', at: { x: 0, y: 13 } },
    },
    wires: [
      ['battery.plus', 'resistor.1', { x: 0, y: 0 }],
      ['battery.plus', 'button.1', { x: 2, y: 6 }],
      ['button.2', 'base.1'],
      ['base.2', 'transistor.b'],
      ['resistor.2', 'led.a'],
      ['led.k', 'transistor.c'],
      ['transistor.e', 'battery.minus', { x: 15, y: 12 }, { x: 0, y: 12 }],
      ['ground.gnd', 'battery.minus'],
    ],
  },
  {
    id: 'amplifier',
    group: 'parts',
    name: 'Make a signal bigger',
    about: 'An op-amp and two resistors make a wave 11 times bigger.',
    parts: {
      generator: { type: 'generator', at: { x: 4, y: 11 }, props: { hz: 100, volts: 0.25, offset: 0.35 } },
      amplifier: { type: 'lm358', at: { x: 12, y: 6 } },
      feedback: { type: 'resistor', at: { x: 5, y: 4 }, turn: 1, props: { ohms: 100_000 } },
      down: { type: 'resistor', at: { x: 2, y: 6 }, props: { ohms: 10_000 } },
      battery: { type: 'battery', at: { x: 21, y: 9 } },
      ground: { type: 'ground', at: { x: 4, y: 16 } },
    },
    wires: [
      ['amplifier.out1', 'feedback.1', { x: 8, y: 2 }],
      ['amplifier.in1-', 'feedback.2'],
      ['feedback.2', 'down.2'],
      ['down.1', 'generator.gnd', { x: 0, y: 15 }, { x: 4, y: 15 }],
      ['amplifier.in1+', 'generator.out', { x: 4, y: 7 }],
      ['amplifier.v-', 'generator.gnd', { x: 8, y: 15 }, { x: 4, y: 15 }],
      ['amplifier.v+', 'battery.plus', { x: 21, y: 5 }],
      ['amplifier.out2', 'amplifier.in2-'],
      ['amplifier.in2+', 'amplifier.v-', { x: 16, y: 15 }, { x: 8, y: 15 }],
      ['battery.minus', 'amplifier.in2+', { x: 21, y: 15 }, { x: 16, y: 15 }],
      ['ground.gnd', 'generator.gnd'],
    ],
    probes: { 1: 'generator.out', 2: 'amplifier.out1' },
    scope: { time: 0.005, volts: 2, trigger: 2, level: 3.9 },
  },
  {
    id: 'blinker',
    group: 'parts',
    name: 'Blink with a 555',
    about: 'A timer chip turns an LED on and off by itself.',
    parts: {
      battery: { type: 'battery', at: { x: -5, y: 6 } },
      timer: { type: '555', at: { x: 12, y: 6 } },
      upper: { type: 'resistor', at: { x: 20, y: 4 }, turn: 1, props: { ohms: 10_000 } },
      lower: { type: 'resistor', at: { x: 20, y: 9 }, turn: 1, props: { ohms: 47_000 } },
      capacitor: { type: 'capacitor-polarised', at: { x: 20, y: 14 }, turn: 1, props: { farads: 1e-5 } },
      filter: { type: 'capacitor', at: { x: 16, y: 14 }, turn: 1, props: { farads: 1e-8 } },
      resistor: { type: 'resistor', at: { x: 2, y: 7 }, props: { ohms: 470 } },
      led: { type: 'led', at: { x: 0, y: 10 }, turn: 1, props: { colour: 'green' } },
      ground: { type: 'ground', at: { x: -5, y: 18 } },
    },
    wires: [
      ['battery.plus', 'timer.vcc', { x: -5, y: 0 }, { x: 16, y: 0 }],
      ['timer.vcc', 'upper.1', { x: 16, y: 2 }],
      ['timer.reset', 'timer.vcc', { x: 7, y: 8 }, { x: 7, y: 0 }, { x: 16, y: 0 }],
      ['timer.dis', 'upper.2'],
      ['upper.2', 'lower.1'],
      ['timer.thr', 'lower.2', { x: 18, y: 7 }, { x: 18, y: 11 }],
      ['timer.trig', 'lower.2', { x: 6, y: 6 }, { x: 6, y: 11 }],
      ['lower.2', 'capacitor.plus'],
      ['timer.ctrl', 'filter.1'],
      ['timer.out', 'resistor.2'],
      ['resistor.1', 'led.a'],
      ['led.k', 'battery.minus', { x: 0, y: 17 }, { x: -5, y: 17 }],
      ['timer.gnd', 'led.k', { x: 5, y: 5 }, { x: 5, y: 17 }, { x: 0, y: 17 }],
      ['filter.2', 'timer.gnd', { x: 16, y: 17 }, { x: 5, y: 17 }, { x: 5, y: 5 }],
      ['capacitor.minus', 'filter.2', { x: 20, y: 17 }, { x: 16, y: 17 }],
      ['ground.gnd', 'battery.minus'],
    ],
    probes: { 1: 'timer.out', 2: 'capacitor.plus' },
    scope: { time: 0.2, volts: 5 },
  },
  {
    id: 'motor',
    group: 'parts',
    name: 'Drive a motor',
    about: 'A MOSFET switches a coil, and a diode catches its spike.',
    parts: {
      battery: { type: 'battery', at: { x: 0, y: 6 }, props: { volts: 12 } },
      generator: { type: 'generator', at: { x: 4, y: 12 }, props: { wave: 'square', hz: 490, volts: 2.5, offset: 2.5 } },
      pulldown: { type: 'resistor', at: { x: 7, y: 13 }, turn: 1, props: { ohms: 100_000 } },
      mosfet: { type: 'irlz44n', at: { x: 12, y: 10 } },
      coil: { type: 'inductor', at: { x: 13, y: 4 }, turn: 1, props: { henries: 0.01, ohms: 24 } },
      diode: { type: '1n4007', at: { x: 17, y: 4 }, turn: 3 },
      ground: { type: 'ground', at: { x: 0, y: 18 } },
    },
    wires: [
      ['battery.plus', 'coil.1', { x: 0, y: 0 }, { x: 13, y: 0 }],
      ['coil.1', 'diode.k'],
      ['coil.2', 'diode.a'],
      ['coil.2', 'mosfet.d'],
      ['generator.out', 'mosfet.g'],
      ['pulldown.1', 'mosfet.g', { x: 7, y: 10 }],
      ['mosfet.s', 'pulldown.2', { x: 13, y: 17 }, { x: 7, y: 17 }],
      ['pulldown.2', 'generator.gnd', { x: 7, y: 17 }, { x: 4, y: 17 }],
      ['generator.gnd', 'battery.minus', { x: 4, y: 17 }, { x: 0, y: 17 }],
      ['ground.gnd', 'battery.minus'],
    ],
    probes: { 1: 'generator.out', 2: 'mosfet.d' },
    scope: { time: 0.0005, volts: 5, trigger: 1, level: 2.5 },
  },
  {
    id: 'button',
    group: 'basics',
    name: 'Press a button',
    about: 'Hold the button down to light the LED.',
    parts: {
      battery: { type: 'battery', at: { x: 0, y: 4 } },
      button: { type: 'push-button', at: { x: 4, y: 0 } },
      resistor: { type: 'resistor', at: { x: 10, y: 0 }, props: { ohms: 470 } },
      led: { type: 'led', at: { x: 15, y: 4 }, turn: 1, props: { colour: 'green' } },
      ground: { type: 'ground', at: { x: 0, y: 9 } },
    },
    wires: [
      ['battery.plus', 'button.1', { x: 0, y: 0 }],
      ['button.2', 'resistor.1'],
      ['resistor.2', 'led.a'],
      ['led.k', 'battery.minus', { x: 15, y: 8 }, { x: 0, y: 8 }],
      ['ground.gnd', 'battery.minus'],
    ],
  },
  {
    id: 'wave',
    group: 'parts',
    name: 'Smooth a wave',
    about: 'Compare the two waves on the oscilloscope.',
    parts: {
      generator: { type: 'generator', at: { x: 0, y: 4 }, props: { hz: 200 } },
      resistor: { type: 'resistor', at: { x: 5, y: 0 } },
      capacitor: { type: 'capacitor', at: { x: 10, y: 4 }, turn: 1 },
      ground: { type: 'ground', at: { x: 0, y: 9 } },
    },
    wires: [
      ['generator.out', 'resistor.1', { x: 0, y: 0 }],
      ['resistor.2', 'capacitor.1'],
      ['capacitor.2', 'generator.gnd', { x: 10, y: 8 }, { x: 0, y: 8 }],
      ['ground.gnd', 'generator.gnd'],
    ],
    probes: { 1: 'generator.out', 2: 'capacitor.1' },
    scope: { time: 0.002, volts: 1, trigger: 1 },
  },
];

/** The commands that build an example on an empty page. Its own names serve as IDs until they are taken. */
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

const WITH_A_BOARD: readonly Example[] = [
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
];

export const EXAMPLES: readonly Example[] = [...CIRCUITS, ...WITH_A_BOARD];

export function buildExample(example: Example): Command[] {
  const end = (name: PinName): { part: string; pin: string } => {
    const [part = '', pin = ''] = name.split('.');
    return { part, pin };
  };
  return [
    ...Object.entries(example.parts).map(([id, p]): Command => ({ do: 'add-part', id, ...p })),
    ...example.wires.map(([from, to, ...bends]): Command => ({ do: 'add-wire', from: end(from), to: end(to), bends })),
    ...([1, 2] as const).flatMap((channel): Command[] => {
      const at = example.probes?.[channel];
      return at ? [{ do: 'set-probe', channel, at: end(at) }] : [];
    }),
    ...(example.code === undefined ? [] : [{ do: 'add-file', name: MAIN_SKETCH, text: example.code } as const]),
  ];
}
