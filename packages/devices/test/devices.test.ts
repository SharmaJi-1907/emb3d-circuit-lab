import { chmod, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CodeEvent, Finding } from '@anu/contract';
import { alive, bench, BLINK, type Bench } from '@anu/build/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BAUDS, Devices, isPortId, readUpload, type System } from '../src/index.ts';
import { plug as plugInto, unplug as unplugFrom } from './bench.ts';

let b: Bench;
let system: System;
let devices: Devices;
const serial = (): Extract<CodeEvent, { type: 'serial' | 'serial-closed' }>[] => b.events.filter((event) => event.type === 'serial' || event.type === 'serial-closed');

const plug = (bus: string, vid: string, pid: string, port?: string, product?: string): Promise<void> => plugInto(system, bus, vid, pid, port, product);
const unplug = (bus: string, port: string): Promise<void> => unplugFrom(system, bus, port);

beforeEach(async () => {
  b = await bench();
  system = { sys: join(b.home, 'sys'), dev: join(b.home, 'dev'), rules: join(b.home, 'rules.d') };
  await mkdir(system.dev, { recursive: true });
  await mkdir(join(system.sys, 'class', 'tty'), { recursive: true });
  // The installed pack says which USB numbers its boards have.
  const pack = join(b.home, 'data', 'packages', 'arduino', 'hardware', 'avr', '1.8.8');
  await mkdir(pack, { recursive: true });
  await writeFile(join(pack, 'boards.txt'), 'uno.name=Arduino UNO\nuno.vid.0=0x2341\nuno.pid.0=0x0043\nmega.name=Arduino Mega or Mega 2560\nmega.vid.0=0x2341\nmega.pid.0=0x0042\n');
  devices = new Devices({ tools: b.tools, tell: (event) => b.events.push(event), system, platform: 'linux', roots: async () => [], openAfter: 30_000 });
});
afterEach(async () => {
  await devices.close();
  await b.close();
});

const states = (findings: readonly Finding[]): string => findings.map((f) => `${f.check}:${f.state}`).join(' ');
const built = async (board = 'arduino:avr:uno'): Promise<string> => {
  await b.plan({ compile: { out: { success: true, builder_result: {} } } });
  const result = await b.tools.build(BLINK, board);
  if (!result.ok) throw new Error(result.text);
  return result.program;
};
const uploads = async (): Promise<readonly string[][]> => (await b.calls()).filter((call) => call.args.includes('upload')).map((call) => call.args.slice(2));

describe('ports', () => {
  it('lists USB serial ports with the board they are, read from /sys only', async () => {
    await plug('1-1', '2341', '0043', 'ttyACM0', 'Arduino Uno');
    await plug('1-2', '1a86', '7523', 'ttyUSB0', 'USB Serial');
    await plug('1-3', '0483', '5740', 'ttyACM1', '<img src=x onerror=alert(1)>');
    await plug('1-4', '046d', 'c52b', undefined, 'A mouse');
    // The computer's own old serial port, and things that only look like ports.
    await mkdir(join(system.sys, 'class', 'tty', 'ttyS0'));
    await writeFile(join(system.dev, 'ttyS0'), '');
    await mkdir(join(system.sys, 'class', 'tty', 'ttyUSB7'));
    await writeFile(join(system.dev, 'ttyUSB7'), '');
    expect(await devices.ports()).toEqual([
      { id: 'ttyACM0', name: 'Arduino UNO (ttyACM0)', board: 'arduino:avr:uno' },
      { id: 'ttyACM1', name: 'img srcx onerroralert(1) (ttyACM1)', board: null },
      { id: 'ttyUSB0', name: 'USB serial chip CH340 (ttyUSB0)', board: null },
    ]);
  });

  it('does not list a port whose device file is gone', async () => {
    await plug('1-1', '2341', '0043', 'ttyACM0');
    await rm(join(system.dev, 'ttyACM0'));
    expect(await devices.ports()).toEqual([]);
  });

  it('has no ports on a system it cannot read yet', async () => {
    await plug('1-1', '2341', '0043', 'ttyACM0');
    const other = new Devices({ tools: b.tools, tell: () => {}, system, platform: 'darwin' });
    expect(await other.ports()).toEqual([]);
  });

  it('asks arduino-cli for the ports of Windows, and keeps only those of USB devices', async () => {
    await b.plan({
      'board list': {
        out: {
          detected_ports: [
            { matching_boards: [], port: { address: 'COM12', protocol: 'serial', properties: { pid: '0x7523', serialNumber: '', vid: '0x1A86' } } },
            { port: { address: 'COM3', protocol: 'serial', properties: { pid: '0x0043', serialNumber: '7533', vid: '0x2341' } } },
            { port: { address: 'COM1', protocol: 'serial' } },
            { port: { address: '192.168.1.7', protocol: 'network', properties: { vid: '0x2341', pid: '0x0043' } } },
            { port: { address: 'COM4 & calc', protocol: 'serial', properties: { vid: '0x2341', pid: '0x0043' } } },
            null,
          ],
        },
      },
    });
    const other = new Devices({ tools: b.tools, tell: () => {}, system, platform: 'win32', roots: async () => [] });
    expect(await other.ports()).toEqual([
      { id: 'COM3', name: 'Arduino UNO (COM3)', board: 'arduino:avr:uno' },
      { id: 'COM12', name: 'USB serial chip CH340 (COM12)', board: null },
    ]);
    expect(states(await other.examine('COM3', 'arduino:avr:uno'))).toBe('cable:ok permission:unknown busy:unknown chip:unknown board:ok wiring:unknown');
    const call = (await b.calls()).find((c) => c.args.includes('board'))!;
    expect(call.env.ARDUINO_NETWORK_PROXY).toBe('http://127.0.0.1:9');
  });

  it('tells the window when a board is plugged in or taken out', async () => {
    devices.watch();
    await plug('1-1', '2341', '0043', 'ttyACM0');
    await expect.poll(() => b.events.filter((e) => e.type === 'ports').at(-1), { timeout: 5000 }).toEqual({ type: 'ports', ports: [{ id: 'ttyACM0', name: 'Arduino UNO (ttyACM0)', board: 'arduino:avr:uno' }] });
    await unplug('1-1', 'ttyACM0');
    await expect.poll(() => b.events.filter((e) => e.type === 'ports').at(-1), { timeout: 5000 }).toEqual({ type: 'ports', ports: [] });
  }, 15_000);

  it('knows a port name from anything else', () => {
    expect(['ttyUSB0', 'ttyACM12', 'COM3', 'COM12'].every(isPortId)).toBe(true);
    expect(['ttyS0', '/dev/ttyUSB0', '../ttyUSB0', 'ttyUSB0/..', 'ttyUSB', 'ttyUSB0 ', 'COM0', 'COM3:', '\\\\.\\COM3', 'LPT1', '', 3, null].some(isPortId)).toBe(false);
  });
});

describe('the connection doctor', () => {
  it('always answers the six checks in the same order, and says unknown when it cannot know', async () => {
    const findings = await devices.examine(null, 'arduino:avr:uno');
    expect(states(findings)).toBe('cable:problem permission:unknown busy:unknown chip:unknown board:unknown wiring:unknown');
    expect(findings[0]!.text).toContain('Many USB cables can only charge');
  });

  it('sees a board, and asks for its port', async () => {
    await plug('1-1', '2341', '0043', 'ttyACM0');
    expect(states(await devices.examine(null, 'arduino:avr:uno'))).toBe('cable:ok permission:unknown busy:unknown chip:unknown board:unknown wiring:unknown');
  });

  it('finds a chip that the system gave no serial port', async () => {
    await plug('1-2', '1a86', '7523');
    await plug('1-4', '046d', 'c52b', undefined, 'A mouse');
    const findings = await devices.examine(null, 'arduino:avr:nano');
    expect(states(findings)).toBe('cable:ok permission:problem busy:unknown chip:unknown board:unknown wiring:unknown');
    expect(findings[0]!.text).toContain('CH340');
    expect(findings[1]!.text).toContain('Unplug it and plug it in again');
  });

  it('names brltty only when the rules of this computer give it this very chip', async () => {
    await plug('1-2', '1a86', '7523');
    const why = async (): Promise<string> => (await devices.examine(null, 'arduino:avr:nano'))[1]!.text;
    // Not installed.
    expect(await why()).not.toContain('brltty');
    // As Ubuntu 24.04 has it: the CH340 is given to brltty, and the lines for the FT232 and the CP210x are switched off.
    await mkdir(system.rules);
    await writeFile(join(system.rules, '85-brltty.rules'), '# Device: 1A86:7523\nENV{PRODUCT}=="1a86/7523/*", ENV{BRLTTY_BRAILLE_DRIVER}="bm", GOTO="brltty_usb_run"\n#ENV{PRODUCT}=="403/6001/*", ENV{BRLTTY_BRAILLE_DRIVER}="ce,md", GOTO="brltty_usb_run"\n');
    expect(await why()).toContain('sudo apt remove brltty');
    await rm(join(system.sys, 'bus', 'usb', 'devices', '1-2'));
    for (const [bus, vid, pid] of [['1-3', '0403', '6001'], ['1-5', '303a', '1001'], ['1-6', '2341', '0043']] as const) {
      await plug(bus, vid, pid);
      expect(await why(), `${vid}:${pid}`).not.toContain('brltty');
      await rm(join(system.sys, 'bus', 'usb', 'devices', bus));
    }
  });

  it('asks for the port of a board that works, also when another chip has none', async () => {
    await plug('1-1', '1a86', '7523', 'ttyUSB0');
    await plug('1-2', '0403', '6001');
    const findings = await devices.examine(null, 'arduino:avr:nano');
    expect(states(findings)).toBe('cable:ok permission:unknown busy:unknown chip:unknown board:unknown wiring:unknown');
    expect(findings[0]!.text).toBe('The computer sees one board. Choose its port. It also sees the chip FT232, which has no serial port.');
  });

  it('knows nothing on a system that it cannot look at yet', async () => {
    const other = new Devices({ tools: b.tools, tell: () => {}, system, platform: 'darwin' });
    const findings = await other.examine(null, 'arduino:avr:uno');
    expect(states(findings)).toBe('cable:unknown permission:unknown busy:unknown chip:unknown board:unknown wiring:unknown');
    expect(findings[0]!.text).toBe('Anu cannot look for boards on this kind of computer yet.');
  });

  it('says on Windows that a board may need a driver', async () => {
    await b.plan({ 'board list': { out: { detected_ports: [] } } });
    const other = new Devices({ tools: b.tools, tell: () => {}, system, platform: 'win32', roots: async () => [] });
    const findings = await other.examine(null, 'arduino:avr:uno');
    expect(states(findings)).toBe('cable:problem permission:unknown busy:unknown chip:unknown board:unknown wiring:unknown');
    expect(findings[0]!.text).toContain('driver');
    expect(findings[0]!.text).not.toContain('sudo');
  });

  it('says that a chosen port is gone', async () => {
    const findings = await devices.examine('ttyUSB0', 'arduino:avr:uno');
    expect(states(findings)).toBe('cable:problem permission:unknown busy:unknown chip:unknown board:unknown wiring:unknown');
    expect(findings[0]!.text).toContain('no longer there');
  });

  it('checks the permission and the chosen board of a real Arduino', async () => {
    await plug('1-1', '2341', '0043', 'ttyACM0');
    expect(states(await devices.examine('ttyACM0', 'arduino:avr:uno'))).toBe('cable:ok permission:ok busy:unknown chip:unknown board:ok wiring:unknown');
    // The options after the board's name do not make it another board.
    expect(states(await devices.examine('ttyACM0', 'arduino:avr:uno:cpu=atmega328'))).toContain('board:ok');
    const wrong = await devices.examine('ttyACM0', 'arduino:avr:mega');
    expect(states(wrong)).toBe('cable:ok permission:ok busy:unknown chip:unknown board:problem wiring:unknown');
    expect(wrong[4]!.text).toContain('Arduino UNO');
    await chmod(join(system.dev, 'ttyACM0'), 0);
    const locked = await devices.examine('ttyACM0', 'arduino:avr:uno');
    expect(states(locked)).toContain('permission:problem');
    // The user's name is not put into the command: the shell fills it in.
    expect(locked[1]!.text).toContain('sudo usermod -aG dialout $USER');
  });

  it('cannot tell which board is behind a common USB chip', async () => {
    await plug('1-2', '1a86', '7523', 'ttyUSB0');
    const findings = await devices.examine('ttyUSB0', 'esp32:esp32:esp32');
    expect(states(findings)).toBe('cable:ok permission:ok busy:unknown chip:unknown board:unknown wiring:unknown');
    expect(findings[4]!.text).toContain('Many different boards use the chip CH340');
    expect(findings[5]!.text).toContain('GPIO 0');
    expect((await devices.examine('ttyUSB0', 'arduino:avr:nano'))[5]!.text).toContain('pins 0 and 1');
  });

  it('refuses what is not a port or a board', async () => {
    await expect(devices.examine('/dev/sda', 'arduino:avr:uno')).rejects.toThrow('cannot be examined');
    await expect(devices.examine('ttyUSB0', '--fqbn')).rejects.toThrow('cannot be examined');
  });

  it.each([
    ['avrdude: stk500_recv(): programmer is not responding\navrdude: stk500_getsync() attempt 1 of 10: not in sync: resp=0x00', { chip: 'problem' }],
    ['avrdude error: expected signature for ATmega328P is 1E 95 0F\n  - double check chip or use -F to carry on regardless', { chip: 'ok', board: 'problem' }],
    ['avrdude OS error: cannot open port /dev/ttyUSB0: Permission denied', { permission: 'problem' }],
    ['avrdude OS error: cannot open port /dev/ttyUSB0: Device or resource busy', { busy: 'problem' }],
    ['A fatal error occurred: Failed to connect to ESP32: No serial data received.', { chip: 'problem' }],
    ['A fatal error occurred: This chip is ESP32-S3 not ESP32. Wrong --chip argument?', { chip: 'ok', board: 'problem' }],
    ['something nobody has seen before', {}],
  ])('reads what a failed upload said: %s', (output, expected) => {
    expect(readUpload(output)).toEqual(expected);
  });
});

describe('uploading', () => {
  beforeEach(() => plug('1-2', '1a86', '7523', 'ttyUSB0'));

  it('uploads the last good build to the chosen port, as a step of its own', async () => {
    const program = await built();
    await b.plan({ upload: { out: 'avrdude done.  Thank you.\n' } });
    expect(await devices.upload(program, 'arduino:avr:uno', 'ttyUSB0')).toEqual({ ok: true });
    expect(await uploads()).toEqual([['upload', '--no-color', '--fqbn', 'arduino:avr:uno', '--port', join(system.dev, 'ttyUSB0'), '--protocol', 'serial', '--input-dir', join(b.home, 'build', 'out')]]);
    // Nothing was compiled again for it.
    expect((await b.calls()).filter((call) => call.args.includes('compile'))).toHaveLength(1);
    expect(states(await devices.examine('ttyUSB0', 'arduino:avr:uno'))).toBe('cable:ok permission:ok busy:unknown chip:ok board:ok wiring:unknown');
  });

  it('starts one upload when it is asked for two at the same moment', async () => {
    const program = await built();
    await b.plan({ upload: { out: 'avrdude done.  Thank you.\n' } });
    const outcomes = await Promise.all([devices.upload(program, 'arduino:avr:uno', 'ttyUSB0'), devices.upload(program, 'arduino:avr:uno', 'ttyUSB0')]);
    expect(outcomes.filter((outcome) => outcome.ok)).toHaveLength(1);
    expect(await uploads()).toHaveLength(1);
  });

  it('never has the serial monitor open while it writes, whichever was asked for first', async () => {
    await plug('1-1', '2341', '0043', 'ttyACM0');
    const program = await built();
    const order: string[] = [];
    const run = b.tools.cli.run.bind(b.tools.cli);
    b.tools.cli.run = async (args, options) => {
      const running = await run(args, options);
      const what = args[0]!;
      if (what !== 'upload' && what !== 'monitor') return running;
      order.push(`${what} starts`);
      void running?.done.then(() => order.push(`${what} ends`));
      return running;
    };
    const upload = () => devices.upload(program, 'arduino:avr:uno', 'ttyACM0');
    const monitor = () => devices.openSerial('ttyACM0', 9600);
    for (const both of [() => Promise.all([upload(), monitor()]), () => Promise.all([monitor(), upload()]).then(([m, u]) => [u, m] as const)]) {
      order.length = 0;
      const [uploaded] = await both();
      expect(uploaded).toEqual({ ok: true });
      const from = order.indexOf('upload starts');
      expect(order.slice(from, from + 2)).toEqual(['upload starts', 'upload ends']);
      expect(order.slice(0, from)).toEqual(from === 0 ? [] : ['monitor starts', 'monitor ends']);
      await devices.closeSerial();
    }
    // A monitor that is really starting when the upload is asked for.
    order.length = 0;
    const opening = monitor();
    await expect.poll(() => order, { timeout: 20_000 }).toContain('monitor starts');
    expect(await upload()).toEqual({ ok: true });
    await opening;
    expect(order).toEqual(['monitor starts', 'monitor ends', 'upload starts', 'upload ends']);
  });

  it('does not try again when it fails, and says what the doctor found', async () => {
    const program = await built();
    await b.plan({ upload: { err: `avrdude: ser_open(): cannot open ${b.home}/x\navrdude: stk500_getsync() attempt 10 of 10: not in sync: resp=0x00\n`, code: 1 } });
    const outcome = await devices.upload(program, 'arduino:avr:uno', 'ttyUSB0');
    expect(outcome).toMatchObject({ ok: false, text: 'The upload did not go through. The upload tool said: avrdude: stk500_getsync() attempt 10 of 10: not in sync: resp=0x00' });
    if (!outcome.ok) expect(states(outcome.findings!)).toBe('cable:ok permission:ok busy:unknown chip:problem board:unknown wiring:unknown');
    expect(await uploads()).toHaveLength(1);
    expect(JSON.stringify(outcome)).not.toContain(b.home);
  });

  it('does not blame the permission of the port for another file that could not be read', async () => {
    const program = await built();
    await b.plan({ upload: { err: "avrdude: can't open input file sketch.ino.hex: Permission denied\n", code: 1 } });
    const outcome = await devices.upload(program, 'arduino:avr:uno', 'ttyUSB0');
    if (outcome.ok) throw new Error('The upload should have failed.');
    expect(states(outcome.findings!)).toContain('permission:ok');
  });

  it('forgets what an upload said about a board once another one is on the same port', async () => {
    const program = await built();
    await b.plan({ upload: { out: 'avrdude done.  Thank you.\n' } });
    expect(await devices.upload(program, 'arduino:avr:uno', 'ttyUSB0')).toEqual({ ok: true });
    expect(states(await devices.examine('ttyUSB0', 'arduino:avr:uno'))).toContain('chip:ok board:ok');
    // Another board of the same kind, in the same socket: the port has its old name again.
    await unplug('1-2', 'ttyUSB0');
    await devices.ports();
    await rm(join(system.sys, 'devices', 'usb1', '1-2'), { recursive: true });
    await plug('1-2', '1a86', '7523', 'ttyUSB0');
    expect(states(await devices.examine('ttyUSB0', 'arduino:avr:uno'))).toContain('chip:unknown board:unknown');
    // And one of another kind, that was changed too fast to be seen missing.
    expect(await devices.upload(program, 'arduino:avr:uno', 'ttyUSB0')).toEqual({ ok: true });
    await unplug('1-2', 'ttyUSB0');
    await rm(join(system.sys, 'devices', 'usb1', '1-2'), { recursive: true });
    await plug('1-3', '10c4', 'ea60', 'ttyUSB0');
    expect(states(await devices.examine('ttyUSB0', 'arduino:avr:uno'))).toContain('chip:unknown board:unknown');
  });

  it('is not stopped by stop, by a new build, or by Anu closing', async () => {
    const program = await built();
    await b.plan({ upload: { out: 'avrdude done.  Thank you.\n', after: 1200, pid: true }, compile: { out: { success: true, builder_result: {} } } });
    const uploading = devices.upload(program, 'arduino:avr:uno', 'ttyUSB0');
    await expect.poll(() => b.pids().catch(() => [])).toHaveLength(1);
    const [pid] = await b.pids();
    expect(devices.uploading).toBe(true);
    b.tools.stop();
    await b.tools.build(BLINK, 'arduino:avr:uno');
    b.tools.close();
    await devices.close();
    // A second upload, or the serial monitor, must wait.
    expect(await devices.upload(program, 'arduino:avr:uno', 'ttyUSB0')).toMatchObject({ ok: false, text: expect.stringContaining('already running') });
    expect(await devices.openSerial('ttyUSB0', 9600)).toMatchObject({ ok: false, text: expect.stringContaining('upload is running') });
    expect(alive(pid!)).toBe(true);
    expect(await uploading).toEqual({ ok: true });
    expect(devices.uploading).toBe(false);
    expect(await uploads()).toHaveLength(1);
  });

  it('only uploads the last good build, for the board it was built for', async () => {
    const program = await built();
    expect(await devices.upload('made-up', 'arduino:avr:uno', 'ttyUSB0')).toMatchObject({ ok: false, text: expect.stringContaining('Build the code') });
    expect(await devices.upload(program, 'arduino:avr:mega', 'ttyUSB0')).toMatchObject({ ok: false, text: expect.stringContaining('Build the code') });
    await b.plan({ compile: { out: { success: false, error: 'Error during build: exit status 1' }, code: 1 } });
    await b.tools.build(BLINK, 'arduino:avr:uno');
    expect(await devices.upload(program, 'arduino:avr:uno', 'ttyUSB0')).toMatchObject({ ok: false, text: expect.stringContaining('Build the code') });
    expect(await uploads()).toEqual([]);
  });

  it.each(['ttyUSB9', '/dev/ttyUSB0', '../../dev/sda', 'ttyS0', '--port', '', 'ttyUSB0;id', null, 7])('never uploads to %j', async (port) => {
    const program = await built();
    expect(await devices.upload(program, 'arduino:avr:uno', port as string)).toMatchObject({ ok: false });
    expect(await devices.openSerial(port as string, 9600)).toMatchObject({ ok: false });
    expect((await b.calls()).filter((call) => call.args.includes('upload') || call.args.includes('monitor'))).toEqual([]);
  });

  it('does not start when the port may not be used', async () => {
    const program = await built();
    await chmod(join(system.dev, 'ttyUSB0'), 0);
    const outcome = await devices.upload(program, 'arduino:avr:uno', 'ttyUSB0');
    expect(outcome).toMatchObject({ ok: false, text: 'You are not allowed to use this port.' });
    if (!outcome.ok) expect(states(outcome.findings!)).toContain('permission:problem');
    expect(await uploads()).toEqual([]);
  });

  it('closes its own serial monitor on that port first, and says so', async () => {
    const program = await built();
    await b.plan({ upload: { out: 'done\n' } });
    expect(await devices.openSerial('ttyUSB0', 115200)).toEqual({ ok: true });
    expect(states(await devices.examine('ttyUSB0', 'arduino:avr:uno'))).toContain('busy:problem');
    expect(await devices.upload(program, 'arduino:avr:uno', 'ttyUSB0')).toEqual({ ok: true });
    expect(serial().at(-1)).toEqual({ type: 'serial-closed', text: 'The serial monitor was closed for the upload.' });
    const order = (await b.calls()).map((call) => call.args[2]).filter((word) => word === 'monitor' || word === 'upload');
    expect(order).toEqual(['monitor', 'upload']);
  });
});

describe('the serial monitor', () => {
  beforeEach(() => plug('1-2', '1a86', '7523', 'ttyUSB0'));

  it('shows what the board sends and sends what the user types', async () => {
    expect(await devices.openSerial('ttyUSB0', 9600)).toEqual({ ok: true });
    await expect.poll(serial).toEqual([{ type: 'serial', text: `open ${join(system.dev, 'ttyUSB0')} baudrate=9600\n` }]);
    devices.writeSerial('hello\n');
    await expect.poll(() => serial().at(-1)).toEqual({ type: 'serial', text: 'echo:hello\n' });
    const call = (await b.calls()).find((c) => c.args.includes('monitor'))!;
    expect(call.args.slice(2)).toEqual(['monitor', '--no-color', '--quiet', '--port', join(system.dev, 'ttyUSB0'), '--protocol', 'serial', '--config', 'baudrate=9600']);
    expect(call.env.ARDUINO_NETWORK_PROXY).toBe('http://127.0.0.1:9');
    await devices.closeSerial();
    // The user closed it, so there is nothing to tell. Typing into a closed monitor does nothing.
    devices.writeSerial('late');
    expect(serial().some((event) => event.type === 'serial-closed')).toBe(false);
  });

  it('says that a helper is missing, and not that the board is gone', async () => {
    for (const said of ['Port monitor error: monitor serial not found\n', 'tool serial-monitor not found\n', 'No monitor available for the port protocol serial\n']) {
      await b.plan({ monitor: { fail: said } });
      expect(await devices.openSerial('ttyUSB0', 9600), said).toMatchObject({ ok: false, text: expect.stringContaining('needs a helper') });
    }
  });

  it('says in plain words why a port did not open', async () => {
    await b.plan({ monitor: { fail: "Port monitor error: command 'open' failed: Permission denied\n" } });
    expect(await devices.openSerial('ttyUSB0', 9600)).toEqual({ ok: false, text: 'You are not allowed to use this port. The connection doctor says how to fix that.' });
    await b.plan({ monitor: { fail: "Port monitor error: command 'open' failed: Serial port busy\n" } });
    expect(await devices.openSerial('ttyUSB0', 9600)).toMatchObject({ ok: false, text: expect.stringContaining('Another program is using this port') });
    expect(serial()).toEqual([]);
  });

  it('tells the window when the board is unplugged', async () => {
    await b.plan({ monitor: { dies: 'Port monitor error: port closed\n', after: 900 } });
    expect(await devices.openSerial('ttyUSB0', 9600)).toEqual({ ok: true });
    await expect.poll(() => serial().at(-1), { timeout: 5000 }).toEqual({ type: 'serial-closed', text: 'The port is gone. Was the board unplugged?' });
  });

  it('opening another port closes the first', async () => {
    await plug('1-1', '2341', '0043', 'ttyACM0');
    await devices.openSerial('ttyUSB0', 9600);
    await devices.openSerial('ttyACM0', 9600);
    await expect.poll(() => serial().at(-1)).toEqual({ type: 'serial', text: `open ${join(system.dev, 'ttyACM0')} baudrate=9600\n` });
    expect(serial().some((event) => event.type === 'serial-closed')).toBe(false);
  });

  it('passes a flood of text on in a few big pieces', async () => {
    await b.plan({ monitor: { flood: 3000 } });
    await devices.openSerial('ttyUSB0', 9600);
    await expect.poll(() => serial().map((e) => e.text).join('').includes('002999 '), { timeout: 10_000 }).toBe(true);
    // Three megabytes arrived. Had every line been a message of its own, there would be thousands.
    expect(serial().length).toBeLessThan(200);
    for (const event of serial()) expect(event.text.length).toBeLessThan(400 * 1024);
  }, 20_000);

  it.each([0, 1, 9601, -9600, 9600.5, Infinity, NaN, '9600', null])('refuses the speed %j', async (baud) => {
    expect(await devices.openSerial('ttyUSB0', baud as number)).toEqual({ ok: false, text: 'That port or speed cannot be opened.' });
    expect((await b.calls()).filter((call) => call.args.includes('monitor'))).toEqual([]);
    expect(BAUDS).toContain(115200);
  });
});
