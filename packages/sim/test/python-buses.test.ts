// Python on both boards talking to other chips: I2C, SPI, a serial port, colour LEDs and a servo.
import type { BoardProgram, Shown } from '@anu/contract';
import { defOf } from '@anu/parts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Lab, near, readAsset, type Row } from './helpers.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
vi.setConfig({ testTimeout: 120_000 });

const wired = (id: string, type: string, wires: Record<string, string>): Row => [id, type, defOf(type)!.pins.map((p) => wires[p.id] ?? (p.role === 'ground' ? '0' : '-')).join(' ')];

/** Runs `text` on a board until it prints "done". */
async function run(circuit: readonly Row[], text: string): Promise<Lab> {
  const lab = new Lab(circuit, readAsset);
  const program: BoardProgram = { kind: 'python', files: [{ name: 'main.py', text }] };
  lab.tell({ type: 'program', part: 'U', program });
  await vi.waitFor(() => expect(lab.heard.some((m) => m.type === 'program-state' && m.state === 'running')).toBe(true), { timeout: 100_000 });
  for (let t = 0; t < 6 && !/done|Error/.test(lab.said('U')); t += 0.1) lab.run(0.1);
  expect(lab.said('U')).toContain('done');
  return lab;
}
const shown = (lab: Lab, part: string): Shown => lab.frame.shown.find((s) => s.part === part)!;

const BOARDS = [
  { type: 'pico', pins: { sda: 'gp0', scl: 'gp1', sck: 'gp18', mosi: 'gp19', miso: 'gp16', tx: 'gp4', rx: 'gp5', lights: 'gp28', servo: 'gp15' }, v5: 'vbus', i2c: 'I2C(0, scl=Pin(1), sda=Pin(0), freq=400000)', spi: 'SPI(0, 1000000, sck=Pin(18), mosi=Pin(19), miso=Pin(16))', uart: 'UART(1, 9600, tx=Pin(4), rx=Pin(5))' },
  { type: 'esp32-devkit-v1', pins: { sda: 'gpio21', scl: 'gpio22', sck: 'gpio18', mosi: 'gpio23', miso: 'gpio19', tx: 'gpio17', rx: 'gpio16', lights: 'gpio4', servo: 'gpio13' }, v5: 'vin', i2c: 'I2C(0, scl=Pin(22), sda=Pin(21), freq=400000)', spi: 'SPI(2, 1000000, sck=Pin(18), mosi=Pin(23), miso=Pin(19))', uart: 'UART(2, 9600, tx=Pin(17), rx=Pin(16))' },
] as const;

describe.each(BOARDS)('$type', ({ type, pins, v5, i2c, spi, uart }) => {
  it('finds the chips on an I2C bus and draws on a screen', async () => {
    const lab = await run(
      [wired('U', type, { '3v3': 'v3', [pins.sda]: 'sda', [pins.scl]: 'scl' }), wired('O', 'oled-ssd1306', { vcc: 'v3', sda: 'sda', scl: 'scl' }), wired('M', 'mpu6050', { vcc: 'v3', sda: 'sda', scl: 'scl' })],
      `from machine import Pin, I2C
i2c = ${i2c}
print(i2c.scan())
print(i2c.readfrom_mem(0x68, 0x75, 1))
# Its pump, how it is filled, which way round, and on.
for c in b'\\x8d\\x14\\x20\\x00\\xa1\\xc8\\xaf':
    i2c.writeto_mem(0x3c, 0x80, bytes([c]))
i2c.writeto(0x3c, b'\\x40' + bytes(1024))
i2c.writeto(0x3c, b'\\x40' + b'\\xff' * 10)
print('done')
`,
    );
    expect(lab.said('U')).toContain('[60, 104]');
    expect(lab.said('U')).toContain("b'h'");
    lab.run(0.1);
    // Ten columns of eight dots at the top left.
    const { dots } = shown(lab, 'O');
    expect([...dots].flatMap((dot, i) => (dot > 0 ? [i] : []))).toEqual(Array.from({ length: 80 }, (_, i) => 128 * Math.floor(i / 10) + (i % 10)));
    expect(lab.warnings).toEqual([]);
  });

  it('gets back over SPI and a serial port what it sends', async () => {
    const lab = await run(
      [wired('U', type, { [pins.mosi]: 'spi', [pins.miso]: 'spi', [pins.sck]: 'clock', [pins.tx]: 'serial', [pins.rx]: 'serial' }), ['R', 'resistor', 'clock 0', { ohms: 10_000 }]],
      `from machine import Pin, SPI, UART
import time
got = bytearray(4)
spi = ${spi}
spi.write_readinto(b'\\x01\\x80\\xa5\\x3c', got)
print('spi', got)
uart = ${uart}
uart.write('hello')
time.sleep_ms(20)
print('uart', uart.read())
print('done')
`,
    );
    expect(lab.said('U')).toContain("spi bytearray(b'\\x01\\x80\\xa5<')");
    expect(lab.said('U')).toContain("uart b'hello'");
  });

  it('sets colour LEDs and turns a servo', async () => {
    const lab = await run(
      [wired('U', type, { [v5]: 'v5', [pins.lights]: 'px', [pins.servo]: 'pwm' }), wired('P', 'pixel-strip', { vcc: 'v5', din: 'px' }), wired('S', 'servo', { vcc: 'v5', signal: 'pwm' })],
      `from machine import Pin, PWM
from neopixel import NeoPixel
import time
p = PWM(Pin(${pins.servo.replace(/\D/g, '')}), freq=50)
p.duty_ns(1500000)
np = NeoPixel(Pin(${pins.lights.replace(/\D/g, '')}), 8)
np[0] = (255, 0, 0)
np[7] = (0, 0, 255)
np.write()
time.sleep_ms(600)
print('done')
`,
    );
    const { dots } = shown(lab, 'P');
    expect([...dots.subarray(0, 6)]).toEqual([255, 0, 0, 0, 0, 0]);
    expect([...dots.subarray(21)]).toEqual([0, 0, 255]);
    near(lab.frame.turned.find((t) => t.part === 'S')!.degrees, 90, 0.05);
  });
});
