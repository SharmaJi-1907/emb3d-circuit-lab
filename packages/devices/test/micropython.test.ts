// The way Anu talks to MicroPython, tried with MicroPython itself: the official firmware for the Raspberry Pi Pico and
// the ESP32, running on the simulator's chips. Everything but the cable is the real thing.
import { readFile } from 'node:fs/promises';
import type { CodeEvent } from '@anu/contract';
import { expect, it, vi } from 'vitest';
import { makeEsp32, makePico, PICO_FLASH, type BoardCore } from '../../sim/vendor/bredbord/index.js';
import { flashOf } from '../../sim/src/boards/uf2.ts';
import { Flow } from '../src/flow.ts';
import { PythonBoard, type PythonLine } from '../src/python.ts';

vi.setConfig({ testTimeout: 240_000 });
const asset = async (name: string): Promise<Uint8Array> => new Uint8Array(await readFile(new URL(`../../sim/assets/${name}`, import.meta.url)));
const core = async (name: string): Promise<WebAssembly.Module> => WebAssembly.compile((await asset(name)) as Uint8Array<ArrayBuffer>);
const CHIPS: Readonly<Record<string, () => Promise<BoardCore>>> = {
  'Raspberry Pi Pico': async () => makePico(await core('rp2040.wasm'), await asset('rp2040-bootrom-b2.bin'), flashOf(await asset('micropython-pico.uf2'), PICO_FLASH)),
  ESP32: async () => makeEsp32(await core('esp32.wasm'), await asset('esp32-rom.elf'), [{ at: 0x1000, bytes: await asset('micropython-esp32.bin') }], false),
};

/** A chip that has started, runs as fast as this computer can, and the line to its serial port. */
function plugged(chip: BoardCore): { line: PythonLine; unplug: () => void } {
  let hear: (bytes: Uint8Array) => void = () => {};
  const typed: number[] = [];
  let on = true;
  let unplug!: () => void;
  const closed = new Promise<undefined>((resolve) => (unplug = () => ((on = false), resolve(undefined))));
  chip.power();
  // A simulated chip starts slower than a real one, which is ready before a user can press anything.
  for (let said = ''; !said.includes('>>> '); said += new TextDecoder().decode(chip.said())) chip.run(1000);
  const go = (): void => {
    if (!on) return;
    for (const until = performance.now() + 8; performance.now() < until; ) {
      while (typed.length && chip.put(typed[0]!)) typed.shift();
      chip.run(1000);
    }
    const said = chip.said();
    if (said.length) hear(new Uint8Array(said));
    setImmediate(go);
  };
  go();
  return { line: { closed, listen: (to) => void (hear = to), write: async (bytes) => void typed.push(...bytes) }, unplug };
}

it.each(Object.keys(CHIPS))('runs, stops, keeps and explains programs on a %s', async (name) => {
  const events: CodeEvent[] = [];
  const tell = (event: CodeEvent): void => void events.push(event);
  const said = (): string => events.flatMap((event) => (event.type === 'serial' ? [event.text] : [])).join('');
  const ends = (): unknown[] => events.flatMap((event) => (event.type === 'python-ended' ? [event.issues] : []));
  const wait = { timeout: 60_000 };
  const { line, unplug } = plugged(await CHIPS[name]!());
  try {
    const board = new PythonBoard(line, new Flow(tell), tell);
    const tools = `# ${'grün '.repeat(120)}\ndef twice(x):\n    return 2 * x\n\ndef wrong():\n    return 1 / 0\n`;

    // With a file beside it.
    await board.run(new Map([['main.py', 'import tools\nprint("it is", tools.twice(21), "°C")\n'], ['tools.py', tools]]));
    await expect.poll(ends, wait).toEqual([[]]);
    expect(said()).toContain('it is 42 °C\r\n');
    expect(said()).not.toMatch(/raw REPL|soft reboot|_anu/);

    // An error in the other file is found there.
    await board.run(new Map([['main.py', 'import tools\n\ntools.wrong()\n'], ['tools.py', tools]]));
    await expect.poll(() => ends()[1], wait).toMatchObject([{ file: 'tools.py', line: 6, text: 'ZeroDivisionError: divide by zero' }]);
    // MicroPython calls missing spaces a mistake in the syntax, unlike the Python of a computer.
    await board.run(new Map([['main.py', 'x = 1\nif x:\nprint(x)\n']]));
    await expect.poll(() => ends()[2], wait).toMatchObject([{ file: 'main.py', line: 3, text: 'SyntaxError: invalid syntax', hint: expect.stringContaining('missing spaces') }]);

    // One that never ends is stopped, and the prompt takes what is typed.
    await board.run(new Map([['main.py', 'import time\nprint("on")\nwhile True:\n    time.sleep(1)\n']]));
    await expect.poll(said, wait).toContain('on\r\n');
    await board.stop();
    await expect.poll(() => ends()[3], wait).toEqual([]);
    board.type('6*7\r');
    await expect.poll(said, wait).toMatch(/>>> 6\*7\r\n42\r\n>>> $/);

    // Kept: it starts with the board.
    await board.save(new Map([['main.py', 'print("kept")\nraise ValueError("no sensor")\n']]));
    await expect.poll(() => ends()[4], wait).toMatchObject([{ file: 'main.py', line: 2, text: 'ValueError: no sensor' }]);
    expect(said()).toContain('kept\r\n');
  } finally {
    unplug();
  }
});
