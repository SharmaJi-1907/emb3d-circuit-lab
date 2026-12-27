// What the test questions are asked against: small made-up states of Anu, one for each name in `questions.json`.
import { BOARDS } from '@anu/boards';
import type { BoardDef, BoardPin, BuildIssue, Circuit, Netlist, Part, Warning, Wire } from '@anu/contract';
import { Meter, METER_VALUES } from '@anu/contract';
import { PARTS } from '@anu/parts';
import type { Known, KnownCommand, KnownExample, LiveValues } from '../src/index.ts';

const pin = (id: string, name: string, kind: BoardPin['kind'], functions: readonly string[], more: Partial<BoardPin> = {}): BoardPin => ({ id, name, kind, functions, volts: 5.5, amps: 0.02, x: 0, y: 0, ...more });

/** A board that does not exist, so that no answer about it can come from anywhere but this data. */
export const TESTINO: BoardDef = {
  id: 'testino',
  name: 'Testino One',
  about: 'A made-up board for tests. It has six digital pins and three analog inputs.',
  build: 'test:test:testino',
  virtual: 'information',
  size: [20, 40, 1.6],
  outline: [
    [0, 0],
    [20, 0],
    [20, 40],
    [0, 40],
  ],
  holes: [],
  pins: [
    pin('d2', 'D2', 'digital', ['interrupt']),
    pin('d3', 'D3', 'digital', ['PWM', 'interrupt']),
    pin('d5', 'D5', 'digital', ['PWM']),
    pin('d11', 'D11', 'digital', ['PWM', 'MOSI']),
    pin('d12', 'D12', 'digital', ['MISO']),
    pin('d13', 'D13', 'digital', ['SCK', 'LED']),
    pin('a0', 'A0', 'analog', ['analog input']),
    pin('a4', 'A4', 'analog', ['analog input', 'SDA']),
    pin('a5', 'A5', 'analog', ['analog input', 'SCL']),
    pin('in9', 'IN9', 'digital', ['Input only'], { amps: 0, warning: 'Input only: it cannot switch anything.' }),
    pin('5v', '5V', 'power', ['5 V out'], { amps: null }),
    pin('gnd', 'GND', 'ground', ['ground'], { volts: 0, amps: null }),
  ],
  solids: [],
  facts: [
    { name: 'Flash memory', value: '32 KB', source: 0 },
    { name: 'Works at', value: '5 V', source: 0 },
  ],
  warnings: ['Keep each pin at or below 20 mA.'],
  page: 'https://example.org/testino',
  sources: [{ for: 'everything about this board', title: 'Made-up data for the tests of Anu' }],
};

/** The commands of the window, as its screens name them. `packages/ui/test/ask.test.ts` checks the real ones. */
const command = (id: string, name: string, keys: readonly string[] = [], words: readonly string[] = [], screen?: string, group = 'Edit'): KnownCommand => ({ id, name, group, keys, words, ...(screen ? { screen } : {}) });
export const COMMANDS: readonly KnownCommand[] = [
  command('new', 'New project', ['Ctrl+N']),
  command('open', 'Open a project', ['Ctrl+O']),
  command('save', 'Save', ['Ctrl+S']),
  command('save-as', 'Save as', ['Ctrl+Shift+S']),
  command('undo', 'Undo', ['Ctrl+Z']),
  command('redo', 'Redo', ['Ctrl+Shift+Z', 'Ctrl+Y']),
  command('theme', 'Light or dark colours', [], ['theme', 'night']),
  command('palette', 'Find a command or a part', ['Ctrl+K']),
  command('shortcuts', 'Shortcuts', ['?'], ['keys', 'help']),
  command('power', 'Power on or off', ['P'], ['run', 'start', 'stop', 'switch', 'simulate'], 'circuit'),
  command('pause', 'Pause', [], [], 'circuit'),
  command('reset', 'Back to time zero', [], [], 'circuit'),
  command('wire', 'Draw a wire', ['W'], ['connect', 'join'], 'circuit'),
  command('turn', 'Turn', ['R'], ['rotate'], 'circuit'),
  command('mirror', 'Mirror', ['M'], ['flip'], 'circuit'),
  command('delete', 'Delete', ['Delete', 'Backspace'], ['remove', 'erase'], 'circuit'),
  command('duplicate', 'Duplicate', ['Ctrl+D'], [], 'circuit'),
  command('zoom-in', 'Zoom in', ['+', '='], [], 'circuit'),
  command('zoom-out', 'Zoom out', ['-'], [], 'circuit'),
  command('fit', 'Show everything', ['F'], ['fit', 'zoom'], 'circuit'),
  command('clip-1', 'Clip channel 1 on', ['1'], [], 'circuit'),
  command('clip-2', 'Clip channel 2 on', ['2'], [], 'circuit'),
  command('scope-auto', 'Oscilloscope: set up automatically', [], [], 'circuit'),
  command('bench-turn', 'Turn on the breadboard', [], ['rotate', '3d'], 'circuit', 'Circuit'),
  command('bench-fit', 'Breadboard: show everything', [], ['fit', 'zoom', '3d'], 'circuit', 'View'),
  command('tour', 'Take the tour', [], ['guide', 'start', 'welcome', 'learn'], undefined, 'Help'),
  command('find-part', 'Search the parts', ['/'], [], 'circuit'),
  command('build', 'Build', ['Ctrl+B'], ['compile', 'check', 'verify'], 'code'),
  command('run', 'Run on the virtual board', ['F5'], [], 'code'),
  command('stop', 'Stop the virtual board', ['Shift+F5'], ['power', 'off', 'halt'], 'code'),
  command('upload', 'Upload to the real board', ['Ctrl+U'], ['flash', 'send', 'program'], 'code'),
  command('doctor', 'Check the connection', [], [], 'code'),
  command('packs', 'Board packs and libraries', [], ['install', 'manager', 'esp32', 'library'], 'code'),
];

export const EXAMPLES: readonly KnownExample[] = [
  { id: 'led', name: 'Light an LED', about: 'A battery, a resistor and an LED.', types: ['battery', 'resistor', 'led', 'ground'] },
  { id: 'divider', name: 'Share a voltage', about: 'Two resistors share the voltage of a battery.', types: ['battery', 'resistor', 'ground'] },
  { id: 'amplifier', name: 'Make a signal bigger', about: 'An op-amp makes a small wave bigger.', types: ['generator', 'lm358', 'resistor', 'battery', 'ground'] },
  { id: 'blinker', name: 'Blink with a 555', about: 'A 555 timer blinks an LED.', types: ['battery', '555', 'resistor', 'capacitor', 'led', 'ground'] },
];

const part = (id: string, type: string, label: string, props: Part['props'] = {}): Part => ({ id, type, label, props, x: 0, y: 0, turn: 0, mirror: false });
const wire = (id: string, a: readonly [string, string], b: readonly [string, string]): Wire => ({ id, a: { part: a[0], pin: a[1] }, b: { part: b[0], pin: b[1] }, bends: [] });
const circuitOf = (parts: readonly Part[], wires: readonly Wire[] = []): Circuit => ({ parts: new Map(parts.map((p) => [p.id, p])), wires: new Map(wires.map((w) => [w.id, w])), junctions: new Map(), probes: new Map(), bench: new Map() });

/** One row of the multimeter for each part: mean volts, RMS volts, mean amps, RMS amps, mean watts. */
function meters(rows: readonly (readonly [volts: number, amps: number, watts: number])[]): Float32Array {
  const out = new Float32Array(rows.length * METER_VALUES);
  rows.forEach(([volts, amps, watts], i) => {
    out[i * METER_VALUES + Meter.meanVolts] = volts;
    out[i * METER_VALUES + Meter.rmsVolts] = Math.abs(volts);
    out[i * METER_VALUES + Meter.meanAmps] = amps;
    out[i * METER_VALUES + Meter.rmsAmps] = Math.abs(amps);
    out[i * METER_VALUES + Meter.meanWatts] = watts;
  });
  return out;
}

// A 9 V battery, 470 Ω and an LED that has 1.8 V across it. Net 0: V1 plus and R1. Net 1: R1 and the LED. Net 2: ground.
const I = (9 - 1.8) / 470;
const LED_PARTS = [part('v1', 'battery', 'V1', { volts: 9 }), part('r1', 'resistor', 'R1', { ohms: 470 }), part('led', 'led', 'LED1'), part('gnd', 'ground', 'GND1')];
const LED_CIRCUIT = circuitOf(LED_PARTS, [wire('w1', ['v1', 'plus'], ['r1', '1']), wire('w2', ['r1', '2'], ['led', 'a']), wire('w3', ['led', 'k'], ['v1', 'minus']), wire('w4', ['v1', 'minus'], ['gnd', 'gnd'])]);
const LED_NETS: Netlist = {
  rev: 1,
  netCount: 3,
  parts: [
    { id: 'v1', type: 'battery', props: { volts: 9, limit: 1 }, nets: [0, 2] },
    { id: 'r1', type: 'resistor', props: { ohms: 470 }, nets: [0, 1] },
    { id: 'led', type: 'led', props: { colour: 'red' }, nets: [1, 2] },
    { id: 'gnd', type: 'ground', props: {}, nets: [2] },
  ],
};
const live = (warnings: readonly Warning[], amps = I): LiveValues => ({
  time: 0.5,
  volts: Float32Array.of(9, 1.8, 0),
  // Into each pin: the battery gives at its plus, so the current into it is negative there.
  amps: Float32Array.of(-amps, amps, amps, -amps, amps, -amps, 0),
  meters: meters([
    [9, -amps, -9 * amps],
    [7.2, amps, 7.2 * amps],
    [1.8, amps, 1.8 * amps],
    [NaN, NaN, NaN],
  ]),
  warnings,
});

const WARN = {
  'led-no-resistor': 'An LED gets too much current and would burn out. Put a resistor in series with it, or a bigger one: about 100 Ω for each volt of the supply.',
  'led-backwards': 'An LED is the wrong way round, so it stays dark. Turn it so that its anode (A) is on the plus side.',
  'not-connected': 'A part has a pin that is joined to nothing. Connect it with a wire, or remove the part if you do not need it.',
} as const;

// The same circuit with a resistor that is joined to nothing.
const FAULT_CIRCUIT = circuitOf([...LED_PARTS, part('r2', 'resistor', 'R2')], [...LED_CIRCUIT.wires.values()]);
const FAULT_NETS: Netlist = { rev: 2, netCount: 5, parts: [...LED_NETS.parts, { id: 'r2', type: 'resistor', props: { ohms: 1000 }, nets: [3, 4] }] };
const faultLive = (warnings: readonly Warning[]): LiveValues => {
  const base = live(warnings);
  return { ...base, volts: Float32Array.of(9, 1.8, 0, NaN, NaN), amps: Float32Array.of(...base.amps, 0, 0), meters: Float32Array.of(...base.meters, NaN, NaN, NaN, NaN, NaN) };
};

const ISSUES: readonly BuildIssue[] = [
  { level: 'error', file: 'sketch.ino', line: 7, column: 3, text: "'ledPin' was not declared in this scope", hint: 'The name ledPin is not known here. Check its spelling, and that it is made before this line.' },
  { level: 'error', file: 'sketch.ino', line: 12, column: 1, text: "expected ';' before '}' token", hint: 'A semicolon ; is missing at the end of line 11. Every statement ends with one.' },
];

const plain: Known = { parts: PARTS, boards: [TESTINO], commands: COMMANDS, examples: EXAMPLES };
/** With the boards Anu really has, as the window gives them. */
const real: Known = { ...plain, boards: BOARDS };

export const CONTEXTS: Readonly<Record<string, Known>> = {
  plain,
  'no-boards': { ...plain, boards: [] },
  led: { ...plain, circuit: LED_CIRCUIT, netlist: LED_NETS, live: live([]) },
  'led-off': { ...plain, circuit: LED_CIRCUIT, netlist: LED_NETS, live: null },
  fault: {
    ...plain,
    circuit: FAULT_CIRCUIT,
    netlist: FAULT_NETS,
    live: faultLive([
      { code: 'not-connected', level: 'info', text: WARN['not-connected'], parts: ['r2'] },
      { code: 'led-no-resistor', level: 'danger', text: WARN['led-no-resistor'], parts: ['led'] },
    ]),
  },
  backwards: { ...plain, circuit: LED_CIRCUIT, netlist: LED_NETS, live: live([{ code: 'led-backwards', level: 'warn', text: WARN['led-backwards'], parts: ['led'] }], 0) },
  uno: { ...plain, circuit: circuitOf([part('uno', 'arduino-uno', 'UNO1')]) },
  errors: { ...plain, issues: ISSUES },
  boards: real,
  'boards-led': { ...real, circuit: LED_CIRCUIT, netlist: LED_NETS, live: live([]) },
  'boards-uno': { ...real, circuit: circuitOf([part('uno', 'arduino-uno', 'UNO1')]) },
};
