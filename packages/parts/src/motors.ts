// Things that move, click or sound, and the chips that drive them. The DC motor and the active buzzer are in outputs.ts.
import type { PartDef, Shape } from '@anu/contract';
import { dip, inRow } from './body.ts';
import { chipBox, type ChipPin } from './chip-box.ts';
import { facts } from './facts.ts';
import { ENGINE, ground, moduleBox, READ_THE_LETTERS, type ModulePin } from './module-box.ts';

const SERVO = 'https://www.adafruit.com/product/169';
const SG90 = 'https://www.kjell.com/globalassets/mediaassets/701916_87897_datasheet_en.pdf';
const STEPPER = 'https://components101.com/sites/default/files/component_datasheet/28byj48-step-motor-datasheet.pdf';
const RELAY = 'https://omronfs.omron.com/en_US/ecb/products/pdf/en-g5v_2.pdf';
const RELAY_BOARD = 'https://sensorkit.joy-it.net/en/sensors/ky-019';
const SONGLE = 'https://www.circuitbasics.com/wp-content/uploads/2015/11/SRD-05VDC-SL-C-Datasheet.pdf';
const PASSIVE = 'https://sensorkit.joy-it.net/en/sensors/ky-006';
const SPEAKER = 'https://www.adafruit.com/product/1890';
const L293D = 'https://www.ti.com/lit/ds/symlink/l293d.pdf';
const ULN2003A = 'https://www.ti.com/lit/ds/symlink/uln2003a.pdf';

const sides: PartDef['pins'] = [
  { id: 'plus', name: '+', x: -2, y: 0, role: 'passive', about: 'Joins the pin that makes the tone.' },
  { id: 'minus', name: '−', x: 2, y: 0, role: 'passive', about: 'Joins ground.' },
];

/** A changeover contact at the right of a relay: its three pins are at `y`, `y + 1` and `y + 2`. */
const changeover = (y: number): readonly Shape[] => [
  { line: [0.6, y + 1, 1.3, y + 0.15] },
  { circle: [0.5, y + 1, 0.12] },
];

const L293D_PINS: readonly ChipPin[] = [
  ['en12', 'EN12', '1,2EN (outputs 1 and 2 on)', 'input', 'High lets outputs 1Y and 2Y work. Put PWM here to set the speed.'],
  ['1a', '1A', '1A (input)', 'input', 'What output 1Y does.'],
  ['1y', '1Y', '1Y (output)', 'output', 'One side of the first motor.'],
  ['gnd1', 'GND', 'GND', 'ground', '0 V, and where its heat goes.'],
  ['gnd2', 'GND', 'GND', 'ground', '0 V, and where its heat goes.'],
  ['2y', '2Y', '2Y (output)', 'output', 'The other side of the first motor.'],
  ['2a', '2A', '2A (input)', 'input', 'What output 2Y does.'],
  ['vcc2', 'VCC2', 'VCC2 (motor supply, up to 36 V)', 'power', 'The supply of the motors. They get about 2.6 V less.'],
  ['en34', 'EN34', '3,4EN (outputs 3 and 4 on)', 'input', 'High lets outputs 3Y and 4Y work. Put PWM here to set the speed.'],
  ['3a', '3A', '3A (input)', 'input', 'What output 3Y does.'],
  ['3y', '3Y', '3Y (output)', 'output', 'One side of the second motor.'],
  ['gnd3', 'GND', 'GND', 'ground', '0 V, and where its heat goes.'],
  ['gnd4', 'GND', 'GND', 'ground', '0 V, and where its heat goes.'],
  ['4y', '4Y', '4Y (output)', 'output', 'The other side of the second motor.'],
  ['4a', '4A', '4A (input)', 'input', 'What output 4Y does.'],
  ['vcc1', 'VCC1', 'VCC1 (5 V)', 'power', 'The supply of the chip itself: 5 V.'],
];
const ULN_PINS: readonly ChipPin[] = [
  ...[1, 2, 3, 4, 5, 6, 7].map((n): ChipPin => [`in${n}`, `IN${n}`, `${n}B (input ${n})`, 'input', `High pulls output ${n} down to ground.`]),
  ['gnd', 'GND', 'E (ground)', 'ground', '0 V. The current of all loads comes out here.'],
  ['com', 'COM', 'COM (for coils)', 'passive', 'Join it to the plus of the loads. Diodes inside then catch the voltage spikes of coils.'],
  ...[7, 6, 5, 4, 3, 2, 1].map((n): ChipPin => [`out${n}`, `OUT${n}`, `${n}C (output ${n})`, 'output', `Pulls its load down to ground while input ${n} is high. It never gives a voltage itself.`]),
];
const chip = (type: string, pins: readonly ChipPin[]): Pick<PartDef, 'pins' | 'symbol' | 'body' | 'prefix' | 'props' | 'category'> => ({
  category: 'chip',
  prefix: 'U',
  props: [],
  ...chipBox(pins, type, 3),
  body: dip(pins.map(([id]) => id), type),
});

export const motors: readonly PartDef[] = [
  {
    type: 'servo',
    name: 'Servo motor (SG90)',
    category: 'motor',
    about: 'A small motor that turns to an angle from 0° to 180° and holds it. The length of a pulse sets the angle.',
    words: ['servo', 'sg90', 'angle', 'arm', 'robot', 'pwm', 'turn', 'motor'],
    prefix: 'SV',
    ...moduleBox(
      [
        ['gnd', 'GND', 'GND (brown wire)', 'ground', '0 V. Join it to the ground of the board too, also when the servo has its own supply.'],
        ['vcc', 'VCC', 'VCC (5 V, red wire)', 'power', 'The supply: about 5 V. While it turns it takes hundreds of mA, so give more than one servo a supply of its own.'],
        ['signal', 'SIG', 'SIG (signal, orange wire)', 'input', 'A pulse every 20 ms. Arduino’s Servo library sends 0.54 ms for 0° and 2.4 ms for 180°.'],
      ],
      'SERVO',
      { art: [{ circle: [1.1, 0.6, 0.9] }, { line: [1.1, 0.6, 1.1, -0.7] }] },
    ),
    props: [],
    trust: 'model-only',
    sources: [
      { for: '4.8 V, 0.1 s for 60°, 180°, height: of a micro servo of the same kind (SG92R)', title: 'Micro servo, product page (Adafruit 169)', url: SERVO },
      { for: 'length with its two ears, and width', title: 'SG90 Micro Servo, data sheet (Luxorparts)', url: SG90 },
      { for: 'model only: pulses of 0.544 to 2.4 ms, 650 mA when held still. It stands at 90° before its first pulse', title: ENGINE },
    ],
    body: { shape: 'servo', mounts: 'beside', legs: inRow(['gnd', 'vcc', 'signal']), size: [32, 12.4, 29], marking: 'SG90' },
    facts: [...facts(0, 'electrical', { 'Supply voltage': '3 to 6 V, usually 4.8 to 5 V', 'It turns': 'about 180°' }), ...facts(0, 'timing', { 'Turns 60° in': '0.1 s at 4.8 V' })],
    page: SERVO,
  },
  {
    type: 'stepper',
    name: 'Stepper motor (28BYJ-48 with driver)',
    category: 'motor',
    about: 'Turns in small exact steps, 2048 for one turn. It comes with a driver board for four pins.',
    words: ['stepper', '28byj-48', '28byj48', 'uln2003', 'step', 'motor', 'turn', 'exact'],
    prefix: 'M',
    ...moduleBox(
      [
        ...[1, 2, 3, 4].map((n): ModulePin => [`in${n}`, `IN${n}`, `IN${n} (coil ${n})`, 'input', `High switches coil ${n} on. Joins any digital pin.`]),
        ['minus', '−', '− (ground)', 'ground', '0 V. Join it to the ground of the board too.'],
        ['plus', '+', '+ (5 V)', 'power', 'The supply of the coils: 5 V, up to 0.2 A.'],
      ],
      'STEPPER',
      { art: [{ circle: [1, 0.7, 1.1] }, { text: 'M', at: [1, 0.7], size: 1 }] },
    ),
    props: [],
    trust: 'model-only',
    sources: [
      { for: '5 V, 4 phases, gears of 1 to 64, 5.625° / 64 for a half step, 50 Ω', title: '28BYJ-48 stepper motor datasheet (Kiatronics)', url: STEPPER },
      { for: 'model only: how hard it pulls and how fast it can follow', title: ENGINE },
    ],
    body: { shape: 'stepper', mounts: 'beside', legs: inRow(['in1', 'in2', 'in3', 'in4', 'minus', 'plus']), size: [42, 28, 29], marking: '28BYJ-48' },
    facts: facts(0, 'electrical', { 'Supply voltage': '5 V', 'Resistance of a coil': '50 Ω', 'One turn': '4096 half steps, or 2048 full steps' }),
    page: STEPPER,
  },
  {
    type: 'relay-module',
    name: 'Relay module (5 V, 1 relay)',
    category: 'switch',
    about: `A switch that a pin of the board works. It can switch a lamp or a motor with a supply of its own.${READ_THE_LETTERS}`,
    words: ['relay', 'ky-019', 'switch', 'coil', 'mains', 'module', 'lamp', 'srd-05vdc'],
    prefix: 'K',
    ...moduleBox(
      [
        ['in', 'S', 'S (signal)', 'input', 'High switches the relay on: COM is then joined to NO.'],
        ['vcc', '+', '+ (5 V)', 'power', 'The supply of the coil: 5 V, about 70 mA while it is on.'],
        ground(),
      ],
      'RELAY',
      {
        art: changeover(-1),
        right: [
          ['no', 'NO', 'NO (normally open)', 'passive', 'Joined to COM only while the relay is on.'],
          ['com', 'COM', 'COM (common)', 'passive', 'The middle contact: what is to be switched.'],
          ['nc', 'NC', 'NC (normally closed)', 'passive', 'Joined to COM while the relay is off.'],
        ],
      },
    ),
    props: [],
    trust: 'model-only',
    sources: [
      { for: 'its pins, and that a high signal switches it on', title: 'KY-019 relay module (Joy-IT)', url: RELAY_BOARD },
      { for: 'the relay: 5 V coil of 70 Ω, 7 A at 28 V DC', title: 'Songle SRD relay datasheet', url: SONGLE },
      { for: 'model only: a transistor with 1 kΩ at its base works a coil of 50 Ω, so it takes 100 mA here. Anu warns above 2 A in the contacts, which the real one still stands', title: ENGINE },
    ],
    body: { shape: 'relay', mounts: 'beside', legs: inRow(['in', 'vcc', 'gnd', 'no', 'com', 'nc']), size: [50, 26, 18.5], marking: 'SRD-05VDC-SL-C' },
    facts: [...facts(1, 'electrical', { 'Coil': '5 V, 71 mA, 70 Ω' }), ...facts(1, 'limits', { 'Current it switches': '7 A at 28 V DC' }), ...facts(1, 'timing', { 'Switches on in': '10 ms at most', 'Switches off in': '5 ms at most' })],
    page: RELAY_BOARD,
  },
  {
    type: 'relay',
    name: 'Relay (5 V coil, 2 contacts)',
    category: 'switch',
    about: 'A coil that moves two switches. A pin of a board is too weak for it: use a transistor, and a diode across the coil.',
    words: ['relay', 'g5v-2', 'coil', 'dpdt', 'switch', 'contact'],
    prefix: 'K',
    ...moduleBox(
      [
        ['coil1', 'COIL', 'COIL 1 (pin 1)', 'passive', 'One end of the coil. It does not matter which way round.'],
        ['coil2', 'COIL', 'COIL 2 (pin 16)', 'passive', 'The other end of the coil.'],
      ],
      'RELAY',
      {
        art: [...changeover(-2), ...changeover(1)],
        right: [
          ['no1', 'NO', 'NO 1 (pin 8)', 'passive', 'Joined to COM 1 only while the coil is on.'],
          ['com1', 'COM', 'COM 1 (pin 4)', 'passive', 'The middle contact of the first switch.'],
          ['nc1', 'NC', 'NC 1 (pin 6)', 'passive', 'Joined to COM 1 while the coil is off.'],
          ['no2', 'NO', 'NO 2 (pin 9)', 'passive', 'Joined to COM 2 only while the coil is on.'],
          ['com2', 'COM', 'COM 2 (pin 13)', 'passive', 'The middle contact of the second switch.'],
          ['nc2', 'NC', 'NC 2 (pin 11)', 'passive', 'Joined to COM 2 while the coil is off.'],
        ],
      },
    ),
    props: [],
    trust: 'checked',
    sources: [
      { for: 'pins, 50 Ω and 100 mA at 5 V, 2 A, 7 ms, size', title: 'Omron G5V-2 relay datasheet (K046)', url: RELAY },
      { for: 'model only: its coil is a resistance, so it makes no voltage spike here. A real one does', title: ENGINE },
    ],
    body: {
      shape: 'relay',
      mounts: 'gap',
      legs: [
        { pin: 'coil1', col: 0, row: 0 },
        { pin: 'com1', col: 3, row: 0 },
        { pin: 'nc1', col: 5, row: 0 },
        { pin: 'no1', col: 7, row: 0 },
        { pin: 'no2', col: 7, row: 3 },
        { pin: 'nc2', col: 5, row: 3 },
        { pin: 'com2', col: 3, row: 3 },
        { pin: 'coil2', col: 0, row: 3 },
      ],
      size: [20.3, 9.9, 11.4],
      marking: 'G5V-2',
    },
    facts: [...facts(0, 'electrical', { Coil: '5 V, 100 mA, 50 Ω' }), ...facts(0, 'limits', { 'Current of a contact': '2 A at 30 V DC' }), ...facts(0, 'timing', { 'Switches on in': '7 ms at most', 'Switches off in': '3 ms at most' })],
    page: RELAY,
  },
  {
    type: 'buzzer-passive',
    name: 'Passive buzzer',
    category: 'output',
    about: 'Plays the tone it is driven with, for example by tone(). On steady 5 V it stays quiet.',
    words: ['buzzer', 'passive', 'piezo', 'tone', 'melody', 'music', 'sound', 'ky-006', 'note'],
    prefix: 'BZ',
    pins: sides,
    props: [],
    symbol: [{ line: [-2, 0, -1, 0, -1, 0.3] }, { line: [2, 0, 1, 0, 1, 0.3] }, { line: [-1.3, 0.3, 1.3, 0.3] }, { arc: [0, 0.3, 1.3, 180, 360] }, { line: [-0.5, -0.1, -0.25, -0.5, 0, -0.1, 0.25, -0.5, 0.5, -0.1] }],
    trust: 'model-only',
    sources: [
      { for: '3.3 to 5 V, 1.5 to 2.5 kHz', title: 'KY-006 passive buzzer module (Joy-IT)', url: PASSIVE },
      { for: 'model only: a resistance of 2.7 kΩ', title: 'Anu' },
    ],
    body: { shape: 'buzzer', mounts: 'board', legs: inRow(['plus', 'minus'], 3), size: [12, 12, 9.5], marking: '+' },
    facts: facts(0, 'electrical', { 'Supply voltage': '3.3 to 5 V', 'Loudest at': '1.5 to 2.5 kHz' }),
    page: PASSIVE,
  },
  {
    type: 'speaker',
    name: 'Speaker (8 Ω)',
    category: 'output',
    about: 'Plays the tone or sound it is driven with. It takes too much current for a pin: use a resistor of 100 Ω or more, or an amplifier.',
    words: ['speaker', 'loudspeaker', 'sound', 'tone', 'music', 'audio', 'melody'],
    prefix: 'LS',
    pins: sides,
    props: [],
    symbol: [{ line: [-2, 0, -0.6, 0] }, { line: [2, 0, 0.6, 0] }, { line: [-0.6, -0.4, 0.6, -0.4, 0.6, 0.4, -0.6, 0.4], closed: true }, { line: [-0.6, -0.4, -1.2, -1.2, 1.2, -1.2, 0.6, -0.4] }],
    trust: 'model-only',
    sources: [
      { for: '8 Ω, 0.25 W, 0.5 W at most, 28 mm', title: 'Mini metal speaker, product page (Adafruit 1890)', url: SPEAKER },
      { for: 'model only: a resistance of 8 Ω', title: 'Anu' },
    ],
    body: { shape: 'speaker', mounts: 'beside', legs: inRow(['plus', 'minus']), size: [28, 28, 4.5] },
    facts: [...facts(0, 'electrical', { Resistance: '8 Ω', Power: '0.25 W' }), ...facts(0, 'limits', { Power: '0.5 W' })],
    page: SPEAKER,
  },
  {
    type: 'l293d',
    name: 'L293D motor driver',
    about: 'Drives two small motors both ways, up to 600 mA each, from the weak pins of a board.',
    words: ['l293d', 'l293', 'h-bridge', 'bridge', 'motor', 'driver', 'direction', 'chip'],
    ...chip('L293D', L293D_PINS),
    trust: 'checked',
    sources: [{ for: 'pins, supplies, 600 mA for each output, the volts it loses, diodes inside', title: 'Texas Instruments L293D datasheet (SLRS008)', url: L293D }],
    facts: [
      ...facts(0, 'electrical', { 'Supply of the chip (VCC1)': '4.5 to 7 V', 'Supply of the motors (VCC2)': 'from VCC1 to 36 V', 'A high output is lower than VCC2 by': '1.4 V (typical)', 'A low output is above ground by': '1.2 V (typical)' }),
      ...facts(0, 'limits', { 'Current of one output': '600 mA, 1.2 A for 100 µs', 'Both supplies': '36 V' }),
      ...facts(0, 'package', { Package: 'DIP-16 (300 mil), fits over the gap of a breadboard' }),
    ],
    page: L293D,
  },
  {
    type: 'uln2003a',
    name: 'ULN2003A driver',
    about: 'Seven strong switches to ground, for relays, motors and lamps, worked by the weak pins of a board.',
    words: ['uln2003', 'uln2003a', 'darlington', 'driver', 'relay', 'stepper', 'transistor', 'array', 'chip'],
    ...chip('ULN2003A', ULN_PINS),
    trust: 'checked',
    sources: [{ for: 'pins, 500 mA, 50 V, the volts it loses, diodes inside', title: 'Texas Instruments ULN2003A datasheet (SLRS027)', url: ULN2003A }],
    facts: [
      ...facts(0, 'electrical', { 'Lost in an output at 200 mA': '1 V (typical)' }),
      ...facts(0, 'limits', { 'Voltage at an output': '50 V', 'Current of one output': '500 mA' }),
      ...facts(0, 'package', { Package: 'DIP-16 (300 mil), fits over the gap of a breadboard' }),
    ],
    page: ULN2003A,
  },
];
