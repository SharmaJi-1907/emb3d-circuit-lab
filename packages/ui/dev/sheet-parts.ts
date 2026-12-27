// One example of every shape a part can have, for the sheet and the tests. The sizes are those of common parts;
// the real list is in packages/parts.
import type { Body, Leg, PartDef, PropDef } from '@anu/contract';

type Legs = readonly (readonly [pin: string, col: number, row: number])[];

const row = (pins: readonly string[], step = 1): Legs => pins.map((pin, i) => [pin, i * step, 0] as const);
/** A chip over the gap: the near row goes right, the far row comes back. */
const dip = (count: number, far = 3): Legs =>
  Array.from({ length: count }, (_, i) => [String(i + 1), i < count / 2 ? i : count - 1 - i, i < count / 2 ? 0 : far] as const);

const number = (key: string, unit: string, value: number): PropDef => ({ kind: 'number', key, label: key, unit, default: value, min: 0, max: 1e9 });
const flag = (key: string, value: boolean): PropDef => ({ kind: 'flag', key, label: key, default: value });
const choice = (key: string, value: string, options: readonly string[]): PropDef => ({ kind: 'choice', key, label: key, default: value, options: options.map((o) => ({ value: o, label: o })) });

function example(type: string, shape: string, mounts: Body['mounts'], size: Body['size'], legs: Legs, more: { marking?: string; props?: readonly PropDef[]; pins?: readonly string[]; board?: string } = {}): PartDef {
  const ids = more.pins ?? [...new Set(legs.map((l) => l[0]))];
  return {
    type,
    name: type,
    category: 'basic',
    about: '',
    words: [],
    prefix: 'X',
    pins: ids.map((id, i) => ({ id, name: id, x: i, y: 0 })),
    props: more.props ?? [],
    symbol: [],
    trust: 'model-only',
    sources: [],
    ...(more.board ? { board: more.board } : {}),
    body: { shape, mounts, size, legs: legs.map(([pin, col, r]): Leg => ({ pin, col, row: r })), ...(more.marking ? { marking: more.marking } : {}) },
  };
}

const LED_COLOURS = ['red', 'yellow', 'green', 'blue', 'white', 'orange'];

export const EXAMPLES: readonly PartDef[] = [
  example('resistor', 'axial', 'board', [6.3, 2.4, 2.4], [['1', 0, 0], ['2', 4, 0]], { props: [number('ohms', 'Ω', 220), number('tolerance', '%', 5)] }),
  example('capacitor', 'radial-ceramic', 'board', [4.5, 2.5, 4.5], row(['1', '2']), { props: [number('farads', 'F', 100e-9)] }),
  example('capacitor-polarised', 'radial-electrolytic', 'board', [6.3, 6.3, 11], row(['plus', 'minus']), { props: [number('farads', 'F', 100e-6)] }),
  example('inductor', 'inductor', 'board', [9, 4, 4], [['1', 0, 0], ['2', 5, 0]], { props: [number('henries', 'H', 1e-3)] }),
  example('1n4148', 'diode-glass', 'board', [3.9, 1.9, 1.9], [['a', 0, 0], ['k', 3, 0]], { marking: '4148' }),
  example('1n4007', 'diode-do41', 'board', [5.2, 2.7, 2.7], [['a', 0, 0], ['k', 4, 0]], { marking: '1N4007' }),
  example('led', 'led', 'board', [5.9, 5.9, 8.6], row(['a', 'k']), { props: [choice('colour', 'red', LED_COLOURS)] }),
  example('led-rgb', 'led-rgb', 'board', [5.9, 5.9, 8.6], row(['r', 'k', 'g', 'b'])),
  example('74hc595', 'dip', 'gap', [19.3, 6.35, 3.3], dip(16), { marking: '74HC595' }),
  example('atmega328p', 'dip', 'gap', [34.8, 7.5, 3.6], dip(28), { marking: 'ATMEGA328P-PU' }),
  example('2n3904', 'to92', 'board', [4.6, 3.6, 4.6], row(['e', 'b', 'c']), { marking: '2N\n3904' }),
  example('irlz44n', 'to220', 'board', [10, 4.5, 15.8], row(['g', 'd', 's']), { marking: 'IRLZ44N' }),
  example('push-button', 'button', 'gap', [6, 6, 4.3], [['1', 0, 0], ['2', 2, 0], ['1', 0, 3], ['2', 2, 3]]),
  example('push-switch', 'push-switch', 'board', [7, 7, 12], [['1', 0, 0], ['c', 1, 0], ['2', 2, 0]], { props: [flag('closed', false)] }),
  example('slide-switch', 'slide-switch', 'board', [8.6, 4.4, 6.7], row(['1', 'c', '2']), { props: [flag('closed', false)] }),
  example('dip-switch', 'dip-switch', 'gap', [11.5, 9.8, 5.2], dip(8), { props: [flag('on1', true), flag('on2', false), flag('on3', false), flag('on4', true)] }),
  example('potentiometer', 'potentiometer', 'board', [9.5, 9.5, 6.8], row(['1', 'w', '2']), { props: [number('ohms', 'Ω', 10e3), number('position', '%', 50)] }),
  example('seven-segment', 'seven-segment', 'gap', [12.6, 19, 8], [...row(['e', 'd', 'k1', 'c', 'dp']), ['b', 4, 6], ['a', 3, 6], ['k2', 2, 6], ['f', 1, 6], ['g', 0, 6]]),
  example('bargraph', 'bargraph', 'gap', [25.4, 10.1, 8], dip(20)),
  example('resistor-network', 'resistor-network', 'board', [22.9, 2.5, 5], row(['c', '1', '2', '3', '4', '5', '6', '7', '8']), { marking: '9A103J', props: [number('ohms', 'Ω', 10e3)] }),
  example('crystal', 'crystal', 'board', [11, 4.7, 3.5], row(['1', '2'], 2), { marking: '16.000' }),
  example('buzzer', 'buzzer', 'board', [12, 12, 9.5], row(['plus', 'minus'], 3)),
  example('speaker', 'speaker', 'beside', [28, 28, 5], [], { pins: ['plus', 'minus'] }),
  example('battery', 'battery-9v', 'beside', [48.5, 26.5, 17.5], [], { pins: ['plus', 'minus'], marking: '9V' }),
  example('battery-aa', 'battery-aa', 'beside', [58, 31.5, 16], [], { pins: ['plus', 'minus'], marking: '2' }),
  example('motor-dc', 'motor', 'beside', [38, 20, 15], [], { pins: ['plus', 'minus'] }),
  example('servo', 'servo', 'beside', [32.3, 12.2, 31], [], { pins: ['gnd', 'vcc', 'signal'], marking: 'SG90' }),
  example('stepper', 'stepper', 'beside', [42, 28, 29], [], { pins: ['in1', 'in2', 'in3', 'in4', 'vcc'], marking: '28BYJ-48' }),
  example('relay', 'relay', 'beside', [50, 26, 18.5], [], { pins: ['vcc', 'gnd', 'in', 'no', 'com', 'nc'], marking: 'SRD-05VDC-SL-C' }),
  example('photoresistor', 'photoresistor', 'board', [5.1, 4.3, 2], row(['1', '2'])),
  example('thermistor', 'thermistor', 'board', [3, 3, 5], row(['1', '2'])),
  example('hc-sr04', 'ultrasonic', 'board', [45, 15, 20], row(['vcc', 'trig', 'echo', 'gnd']), { marking: 'HC-SR04' }),
  example('pir', 'pir', 'beside', [32, 24, 25], [], { pins: ['vcc', 'out', 'gnd'], marking: 'HC-SR501' }),
  example('dht11', 'dht', 'board', [12, 5.5, 15.5], row(['vcc', 'data', 'nc', 'gnd']), { marking: 'DHT11' }),
  example('dht22', 'dht', 'board', [15.1, 7.7, 20], row(['vcc', 'data', 'nc', 'gnd']), { marking: 'DHT22' }),
  example('ir-receiver', 'ir-receiver', 'board', [6.4, 5, 7], row(['out', 'gnd', 'vcc']), { marking: 'VS1838B' }),
  example('joystick', 'joystick', 'beside', [34, 26, 32], [], { pins: ['gnd', 'vcc', 'vrx', 'vry', 'sw'] }),
  example('keypad', 'keypad', 'beside', [69, 77, 1], [], { pins: ['r1', 'r2', 'r3', 'r4', 'c1', 'c2', 'c3', 'c4'] }),
  example('oled', 'oled', 'board', [27.3, 27.8, 4], row(['gnd', 'vcc', 'scl', 'sda']), { marking: 'SSD1306' }),
  example('lcd-1602', 'lcd-1602', 'beside', [80, 36, 13], [], { pins: ['vss', 'vdd', 'vo', 'rs', 'rw', 'e', 'd0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'a', 'k'] }),
  example('pixel-ring', 'pixel-ring', 'beside', [37, 37, 3], [], { pins: ['gnd', 'vcc', 'din', 'dout'], marking: '12' }),
  example('pixel-strip', 'pixel-strip', 'beside', [51.1, 10.2, 3], [], { pins: ['gnd', 'vcc', 'din', 'dout'], marking: '8' }),
  example('led-matrix', 'led-matrix', 'beside', [32, 32, 14], [], { pins: ['vcc', 'gnd', 'din', 'cs', 'clk'], marking: 'MAX7219' }),
  example('four-digits', 'four-digits', 'beside', [42, 24, 12], [], { pins: ['clk', 'dio', 'vcc', 'gnd'], marking: 'TM1637' }),
  example('mpu6050', 'module', 'board', [20.3, 15.6, 3], row(['vcc', 'gnd', 'scl', 'sda', 'xda', 'xcl', 'ad0', 'int']), { marking: 'MPU-6050' }),
  example('arduino-uno', 'board', 'beside', [68.6, 53.4, 15], [], { board: 'uno', pins: [] }),
  example('arduino-nano', 'board', 'beside', [43.2, 17.8, 8], [], { board: 'nano', pins: [] }),
  example('voltmeter', 'meter', 'beside', [45, 26, 20], [], { pins: ['plus', 'minus'] }),
  example('generator', 'generator', 'beside', [60, 40, 22], [], { pins: ['out', 'gnd'], props: [choice('wave', 'sine', ['sine', 'square', 'triangle'])] }),
  example('mystery', 'no-such-shape', 'board', [10, 8, 5], row(['1', '2', '3']), { marking: 'XYZ' }),
];
