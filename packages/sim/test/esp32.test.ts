// The virtual ESP32 with real Python programs, on the official MicroPython. Time is fake, so it is exact.
import type { BoardProgram } from '@anu/contract';
import { defOf } from '@anu/parts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Lab, near, readAsset, type Row } from './helpers.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
// The chip takes seconds of real time to start.
vi.setConfig({ testTimeout: 120_000 });

const esp32 = (wires: Record<string, string>): Row => ['U', 'esp32-devkit-v1', defOf('esp32-devkit-v1')!.pins.map((p) => wires[p.id] ?? (p.role === 'ground' ? '0' : '-')).join(' ')];

async function start(circuit: readonly Row[], text: string): Promise<Lab> {
  const lab = new Lab(circuit, readAsset);
  const program: BoardProgram = { kind: 'python', files: [{ name: 'main.py', text }] };
  lab.tell({ type: 'program', part: 'U', program });
  await vi.waitFor(() => expect(lab.heard.some((m) => m.type === 'program-failed' || (m.type === 'program-state' && m.state === 'running'))).toBe(true), { timeout: 100_000 });
  return lab;
}

it('runs Python: a pin that switches an LED, a voltage in and out, and what it prints', async () => {
  const lab = await start(
    [
      esp32({ '3v3': 'v3', gpio23: 'out', gpio34: 'mid', gpio25: 'dac', gpio2: 'blue' }),
      ['R', 'resistor', 'out a', { ohms: 330 }],
      ['D', 'led', 'a 0'],
      ['R1', 'resistor', 'v3 mid', { ohms: 10_000 }],
      ['R2', 'resistor', 'mid 0', { ohms: 10_000 }],
      ['R3', 'resistor', 'dac 0', { ohms: 100_000 }],
    ],
    'from machine import ADC, DAC, Pin\nled = Pin(23, Pin.OUT, value=1)\nPin(2, Pin.OUT, value=1)\nDAC(Pin(25)).write(128)\nprint("uV", ADC(Pin(34), atten=ADC.ATTN_11DB).read_uv())\n',
  );
  lab.run(0.7);
  expect(lab.said('U')).toMatch(/uV \d+/);
  near(Number(/uV (\d+)/.exec(lab.said('U'))![1]) / 1e6, 1.65, 0.05);
  near(lab.volts('dac'), (3.3 * 128) / 255, 0.03);
  expect(lab.amps('R')).toBeGreaterThan(0.003);
  expect(lab.glow('D')).toBeGreaterThan(0.1);
  expect(lab.glow('U')).toBe(1);
  expect(lab.warnings).toEqual([]);
  expect(lab.heard.filter((m) => m.type === 'program-state').map((m) => m.state)).toEqual(['loading', 'running', 'ended']);
});

it('shows file and line of a mistake', async () => {
  const lab = await start([esp32({})], 'x = 1\nprint(y)\n');
  lab.run(0.7);
  expect(lab.heard.find((m) => m.type === 'program-error')).toEqual({ type: 'program-error', part: 'U', text: "NameError: name 'y' isn't defined", at: { file: 'main.py', line: 2 } });
});

it('starts again when the program asks for it, with its files and its serial ports', async () => {
  const lab = await start(
    [esp32({ '3v3': 'v3', gpio17: 'serial', gpio16: 'serial', gpio23: 'out' }), ['R', 'resistor', 'out 0', { ohms: 1000 }]],
    `import machine, os, time
from machine import Pin, UART
uart = UART(2, 9600, tx=17, rx=16)
uart.write('hello')
time.sleep_ms(20)
print('uart', uart.read())
if 'once' in os.listdir():
    print('done')
else:
    Pin(23, Pin.OUT, value=1)
    open('once', 'w').close()
    print('again')
    time.sleep_ms(20)
    machine.reset()
`,
  );
  for (let t = 0; t < 3 && !lab.said('U').includes('done'); t += 0.1) lab.run(0.1);
  expect(lab.said('U').match(/uart b'hello'|again|done/g)).toEqual(["uart b'hello'", 'again', "uart b'hello'", 'done']);
  expect(lab.said('U').match(/^ets /gm)).toHaveLength(2);
  // Its pin was let go.
  near(lab.volts('out'), 0, 0.01);
});
