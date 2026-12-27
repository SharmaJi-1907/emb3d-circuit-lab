// A stand-in for arduino-cli, for the browser version and the tests. It keeps to the contract, but it compiles nothing:
// it finds a few plain mistakes, and it writes down what a simple sketch would do, so that the stand-in simulator can act it out.
import type { BoardId, BuildIssue, BuildResult, CodeEvent, CodeTools, DebugInfo, Finding, Firmware, Library, Outcome, Pack, Port } from '@anu/contract';
import { languageOf, MAIN_SKETCH, mainOf, pythonError, whyNot } from '@anu/document';

/** What the stand-in understood of a sketch. */
export interface Pretend {
  /** It switches the board's own light. */
  readonly light: boolean;
  /** Milliseconds the light is on, and then off. 0: it stays on. */
  readonly wait: number;
  /** What it prints on each turn of loop(). `%n` is a number that rises and falls. */
  readonly prints: readonly string[];
  /** Milliseconds for one turn of loop(). */
  readonly every: number;
  /** It sends back what is typed to it. */
  readonly listens: boolean;
}

const MARK = 'pretend:';
/**
 * A real program for sketches known by heart, so that the real simulator has something to run in a browser. Asked
 * with `debug`, it may answer with one that was built for debugging, and with what a debugger needs.
 */
export type KnownPrograms = (sketch: Readonly<Record<string, string>>, board: BoardId, debug?: boolean) => string | { readonly hex: string; readonly debug: DebugInfo } | null;

export function readPretend(hex: string): Pretend | null {
  if (!hex.startsWith(MARK)) return null;
  try {
    return JSON.parse(hex.slice(MARK.length)) as Pretend;
  } catch {
    return null;
  }
}

/** The files a C++ compiler reads. */
const inC = (file: string): boolean => /\.(ino|h|c|cpp)$/.test(file);
const withoutComments = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/\/\/.*$/gm, '');

export function pretendOf(sketch: Readonly<Record<string, string>>): Pretend {
  const code = Object.values(sketch).map(withoutComments).join('\n');
  const waits = [...code.matchAll(/\b(?:_delay_ms|delay)\s*\(\s*(\d+)\s*\)/g)].map((m) => Number(m[1]));
  const prints = [...code.matchAll(/\bSerial\.print(ln)?\s*\(\s*(?:"((?:[^"\\]|\\.)*)"|[^)]*)\s*\)/g)].map((m) => `${m[2] === undefined ? '%n' : m[2]}${m[1] ? '\r\n' : ''}`);
  return {
    light: /\bdigitalWrite\s*\(\s*(LED_BUILTIN|13)\b|\bPORT[BC] \^=|\bsbi PIN[BC]\b/.test(code),
    wait: waits[0] ?? (/\bsbi PIN[BC]\b/.test(code) ? 500 : 0),
    prints,
    every: Math.max(50, waits.reduce((sum, ms) => sum + ms, 0)),
    listens: /\bSerial\.(read|readString|parseInt)\b/.test(code),
  };
}

const HINTS: Readonly<Record<string, string>> = {
  semicolon: 'A line is not finished. Put a semicolon ; at its end.',
  bracket: 'A curly bracket is missing. Every { needs its }.',
  setup: 'Every sketch needs a setup() and a loop(), even when one of them is empty.',
};

/** The few mistakes the stand-in can see. A real compiler finds many more. */
export function issuesOf(sketch: Readonly<Record<string, string>>): BuildIssue[] {
  const issues: BuildIssue[] = [];
  const all = Object.values(sketch).map(withoutComments).join('\n');
  for (const [file, text] of Object.entries(sketch).filter(([name]) => inC(name))) {
    const lines = withoutComments(text).split('\n');
    let open = 0;
    lines.forEach((line, i) => {
      const code = line.replace(/"(?:[^"\\]|\\.)*"/g, '""').trim();
      for (const letter of code) open += letter === '{' ? 1 : letter === '}' ? -1 : 0;
      const warning = /^#warning\s+(.*)$/.exec(code);
      if (warning) issues.push({ level: 'warning', file, line: i + 1, column: 2, text: `#warning ${warning[1]}` });
      const next = lines.slice(i + 1).find((l) => l.trim())?.trim() ?? '';
      // A call or a value that just ends, where a statement must end with a semicolon.
      if (/^(?!if\b|for\b|while\b|switch\b|else\b|#)[\w.]+.*[\w)\]"]$/.test(code) && !/^(void|int|bool|float|long|char|unsigned|byte|String)\b.*\)$/.test(code) && !next.startsWith('{'))
        issues.push({ level: 'error', file, line: i + 2, column: 1, text: `expected ';' before '${next.split(/\W/)[0] || '}'}'`, hint: HINTS.semicolon! });
    });
    if (open !== 0) issues.push({ level: 'error', file, line: lines.length, column: 1, text: open > 0 ? "expected '}' at end of input" : "expected declaration before '}' token", hint: HINTS.bracket! });
  }
  if (mainOf(Object.keys(sketch)) === MAIN_SKETCH) for (const name of ['setup', 'loop']) if (!new RegExp(`\\bvoid\\s+${name}\\s*\\(`).test(all)) issues.push({ level: 'error', file: null, line: 0, column: 0, text: `undefined reference to \`${name}'`, hint: HINTS.setup! });
  return issues;
}

/** Bytes of program memory and of working memory on the boards the stand-in knows. */
const ROOM: Readonly<Record<string, readonly [flash: number, memory: number]>> = {
  'arduino:avr:uno': [32256, 2048],
  'arduino:avr:nano': [30720, 2048],
  'arduino:avr:mega': [253952, 8192],
};

const MB = 1024 * 1024;
const PACKS: readonly Omit<Pack, 'installed'>[] = [
  { id: 'arduino:avr', name: 'Arduino AVR Boards', newest: '1.8.8', download: 48 * MB, boards: [{ id: 'arduino:avr:uno', name: 'Arduino Uno' }, { id: 'arduino:avr:nano', name: 'Arduino Nano' }, { id: 'arduino:avr:nano:cpu=atmega328old', name: 'Arduino Nano (old bootloader)' }, { id: 'arduino:avr:mega', name: 'Arduino Mega or Mega 2560' }, { id: 'arduino:avr:leonardo', name: 'Arduino Leonardo' }, { id: 'arduino:avr:micro', name: 'Arduino Micro' }, { id: 'arduino:avr:pro', name: 'Arduino Pro Mini (5 V, 16 MHz)' }] },
  { id: 'arduino:mbed_rp2040', name: 'Arduino Mbed OS RP2040 Boards', newest: '4.6.0', download: 108 * MB, boards: [{ id: 'arduino:mbed_rp2040:pico', name: 'Raspberry Pi Pico' }] },
  { id: 'esp32:esp32', name: 'ESP32 boards', newest: '3.3.12', download: 1729 * MB, maker: 'Espressif', note: 'A very large download, and it takes even more room once it is unpacked. MicroPython on an ESP32 does not need it.', boards: [{ id: 'esp32:esp32:esp32', name: 'ESP32 Dev Module' }, { id: 'esp32:esp32:esp32s3', name: 'ESP32-S3 Dev Module' }, { id: 'esp32:esp32:esp32c3', name: 'ESP32-C3 Dev Module' }] },
  { id: 'esp8266:esp8266', name: 'ESP8266 boards', newest: '3.1.2', download: 109 * MB, maker: 'the ESP8266 community', note: 'It needs Python 3, which most Linux computers have.', boards: [{ id: 'esp8266:esp8266:nodemcuv2', name: 'NodeMCU 1.0 (ESP8266)' }, { id: 'esp8266:esp8266:d1_mini', name: 'WEMOS D1 mini (ESP8266)' }] },
  { id: 'STMicroelectronics:stm32', name: 'STM32 boards', newest: '3.1.0', download: null, maker: 'STMicroelectronics', note: 'To put a program on the board, STM32CubeProgrammer from ST has to be installed too.', boards: [{ id: 'STMicroelectronics:stm32:GenF1:pnum=BLUEPILL_F103C8', name: 'Blue Pill (STM32F103C8)' }] },
];
const FIRMWARE: readonly Firmware[] = [
  { id: 'RPI_PICO', name: 'Raspberry Pi Pico', version: '1.29.0', download: 680_960, by: 'drive', boards: ['arduino:mbed_rp2040:pico'] },
  { id: 'ESP32_GENERIC', name: 'ESP32', version: '1.29.0', download: 1_790_544, by: 'port', boards: ['esp32:esp32:esp32'] },
];
const LIBRARIES: readonly Omit<Library, 'installed'>[] = [
  { name: 'Servo', author: 'Arduino', about: 'Turns a servo motor to an angle.', newest: '1.2.2' },
  { name: 'LiquidCrystal', author: 'Arduino', about: 'Writes text on a character display (LCD).', newest: '1.0.7' },
  { name: 'DHT sensor library', author: 'Adafruit', about: 'Reads temperature and humidity from DHT11 and DHT22 sensors.', newest: '1.4.6' },
  { name: 'Adafruit NeoPixel', author: 'Adafruit', about: 'Drives strips and rings of coloured LEDs.', newest: '1.12.3' },
  { name: 'Stepper', author: 'Arduino', about: 'Turns a stepper motor step by step.', newest: '1.1.3' },
];

/** How the stand-in behaves. The browser tests change it to see what the window does when things go wrong. */
export interface Mood {
  /** arduino-cli is there. */
  readonly tools: boolean;
  readonly online: boolean;
  readonly ports: readonly Port[];
  /** What the connection doctor finds. A `problem` among them makes an upload fail. */
  readonly findings: readonly Finding[];
  /** Milliseconds each piece of work takes. */
  readonly pace: number;
}

export interface BrowserCode extends CodeTools {
  /** For the browser tests. */
  pretend(change: Partial<Mood>): void;
}

const KEY = 'anu:code';
const OFFLINE = 'This computer is not connected to the internet. Connect it, then try again. What is already installed keeps working.';
const HEALTHY: readonly Finding[] = [
  { check: 'cable', state: 'ok', text: 'The board is plugged in and answers.' },
  { check: 'permission', state: 'ok', text: 'Anu is allowed to use the port.' },
  { check: 'busy', state: 'ok', text: 'No other program is using the port.' },
  { check: 'chip', state: 'ok', text: 'The chip answers: ATmega328P.' },
  { check: 'board', state: 'ok', text: 'The chosen board fits this chip.' },
];

export function browserCode(known: KnownPrograms = () => null): BrowserCode {
  let mood: Mood = { tools: true, online: true, ports: [], findings: HEALTHY, pace: 120 };
  let hear: (event: CodeEvent) => void = () => {};
  const kept = ((): { packs: string[]; libraries: string[] } => {
    try {
      return { packs: ['arduino:avr'], libraries: [], ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as object) };
    } catch {
      return { packs: ['arduino:avr'], libraries: [] };
    }
  })();
  const keep = (): void => {
    try {
      localStorage.setItem(KEY, JSON.stringify(kept));
    } catch {
      // Without storage, what was installed lasts until the page closes.
    }
  };
  /** Stops the work that is going on, if it can be stopped. */
  let stopNow: (() => void) | null = null;
  let builds = 0;
  let program = '';
  let uploaded: Pretend | null = null;
  let serial: { timer: ReturnType<typeof setInterval> } | null = null;

  /** Waits in `steps` pieces and tells the progress. Answers false when it was stopped. */
  const work = (text: string, steps: number): Promise<boolean> =>
    new Promise((resolve) => {
      let done = 0;
      const stop = (): void => {
        clearInterval(timer);
        stopNow = null;
        resolve(false);
      };
      const timer = setInterval(() => {
        hear({ type: 'progress', text, share: ++done / steps });
        if (done < steps) return;
        clearInterval(timer);
        if (stopNow === stop) stopNow = null;
        resolve(true);
      }, mood.pace);
      stopNow?.();
      stopNow = stop;
      hear({ type: 'progress', text, share: 0 });
    });

  const fetch = async (what: string, list: string[], id: string): Promise<Outcome> => {
    if (!mood.online) return { ok: false, text: OFFLINE };
    if (!(await work(`Downloading ${what}…`, 4))) return { ok: false, text: 'Stopped. Nothing was installed.' };
    if (!list.includes(id)) list.push(id);
    keep();
    return { ok: true };
  };
  const drop = (list: string[], id: string): Outcome => {
    const at = list.indexOf(id);
    if (at >= 0) list.splice(at, 1);
    keep();
    return { ok: true };
  };

  /** What the stand-in does with a Python program: it prints the fixed texts, and knows one mistake, a name nobody made. */
  const python = async (files: Readonly<Record<string, string>>, port: string): Promise<Outcome> => {
    if (!mood.ports.some((p) => p.id === port)) return { ok: false, text: 'The board is no longer plugged in.' };
    if (!mood.findings.every((f) => f.state !== 'problem')) return { ok: false, text: 'The board does not answer as MicroPython does. Put MicroPython on it first.' };
    if (!(await work('Sending the program to the board…', 2))) return { ok: false, text: 'Stopped.' };
    const main = files['main.py'] ?? '';
    for (const [, text] of main.matchAll(/\bprint\("([^"]*)"\)/g)) hear({ type: 'serial', text: `${text}\r\n` });
    const wrong = main.split('\n').findIndex((line) => /^\s*nobody\b/.test(line));
    const traceback = `Traceback (most recent call last):\r\n  File "<stdin>", line ${wrong + 1}, in <module>\r\nNameError: name 'nobody' isn't defined\r\n`;
    if (wrong >= 0) hear({ type: 'serial', text: traceback });
    const issue = wrong < 0 ? null : pythonError(traceback, new Set(Object.keys(files)));
    if (issue || !/\bwhile True:/.test(main)) setTimeout(() => hear({ type: 'python-ended', issues: issue ? [issue] : [] }), mood.pace);
    return { ok: true };
  };

  return {
    pretend(change) {
      mood = { ...mood, ...change };
      if (change.ports) hear({ type: 'ports', ports: mood.ports });
    },
    tools: async () => (mood.tools ? { version: 'stand-in' } : null),
    async getTools() {
      if (!mood.online) return { ok: false, text: OFFLINE };
      if (!(await work('Downloading the build tools…', 4))) return { ok: false, text: 'Stopped. Nothing was installed.' };
      mood = { ...mood, tools: true };
      return { ok: true };
    },
    async build(sketch, board, options): Promise<BuildResult> {
      const failed = (reason: Extract<BuildResult, { ok: false }>['reason'], text: string, issues: readonly BuildIssue[] = []): BuildResult => ({ ok: false, reason, issues, text });
      if (mainOf(Object.keys(sketch)) === 'main.py') return failed('failed', 'A Python program is not built: the board reads it as it is.');
      const language = languageOf(Object.keys(sketch));
      const why = language && whyNot(language.id, board);
      if (why !== undefined) return failed('failed', why);
      if (!mood.tools) return failed('no-tools', 'The build tools (arduino-cli) are not installed yet.');
      const pack = PACKS.find((p) => p.boards.some((b) => b.id === board));
      if (!pack || !kept.packs.includes(pack.id)) return failed('no-pack', `The board pack “${pack?.name ?? board}” is not installed yet.`);
      if (!(await work('Building…', 2))) return failed('stopped', 'Stopped.');
      const issues = issuesOf(sketch);
      if (issues.some((i) => i.level === 'error')) return failed('errors', issues.map((i) => `${i.file ?? 'sketch'}:${i.line}:${i.column}: ${i.level}: ${i.text}`).join('\n'), issues);
      const code = Object.values(sketch).join('\n');
      const [flash, memory] = ROOM[board] ?? [1310720, 327680];
      const words = [...code.matchAll(/"((?:[^"\\]|\\.)*)"/g)].reduce((sum, m) => sum + m[1]!.length + 1, 0);
      program = `build-${++builds}`;
      const virtual = board in ROOM;
      // Like the real tools: without a debug build of its own, a program is built as always.
      const found = virtual ? ((options?.debug ? known(sketch, board, true) : null) ?? known(sketch, board)) : null;
      const real = typeof found === 'string' ? { hex: found } : found;
      return {
        ok: true,
        program,
        hex: virtual ? (real?.hex ?? MARK + JSON.stringify(pretendOf(sketch))) : null,
        ...(real && 'debug' in real ? { debug: real.debug } : {}),
        issues,
        flash: { used: Math.min(flash, 444 + 26 * code.split('\n').length + words), of: flash },
        memory: { used: Math.min(memory, 9 + words + (/\bSerial\b/.test(code) ? 175 : 0)), of: memory },
      };
    },
    async stop() {
      stopNow?.();
    },
    packs: async () => PACKS.map((p) => ({ ...p, installed: kept.packs.includes(p.id) ? p.newest : null })),
    installPack: (id) => fetch(PACKS.find((p) => p.id === id)?.name ?? id, kept.packs, id),
    removePack: async (id) => drop(kept.packs, id),
    async libraries(search) {
      const words = search.toLowerCase().split(/\s+/).filter(Boolean);
      const all = LIBRARIES.map((l) => ({ ...l, installed: kept.libraries.includes(l.name) ? l.newest : null }));
      if (!words.length) return all.filter((l) => l.installed);
      return all.filter((l) => words.every((w) => `${l.name} ${l.author} ${l.about}`.toLowerCase().includes(w)));
    },
    installLibrary: (name) => fetch(name, kept.libraries, name),
    removeLibrary: async (name) => drop(kept.libraries, name),
    ports: async () => mood.ports,
    async upload(ticket, _board, port) {
      if (ticket !== program) return { ok: false, text: 'This program is no longer there. Build it again.' };
      if (!mood.ports.some((p) => p.id === port)) return { ok: false, text: 'The board is no longer plugged in.', findings: [{ check: 'cable', state: 'problem', text: 'No board answers on this port. Check the cable: some USB cables only charge.' }] };
      // An upload is never stopped half-way.
      for (let done = 1; done <= 4; done++) {
        await new Promise((resolve) => setTimeout(resolve, mood.pace));
        hear({ type: 'progress', text: 'Uploading…', share: done / 4 });
      }
      if (mood.findings.some((f) => f.state === 'problem')) return { ok: false, text: 'The program did not reach the board.', findings: mood.findings };
      uploaded = { light: true, wait: 500, prints: [], every: 1000, listens: true };
      return { ok: true };
    },
    examine: async (port) => (port !== null && mood.ports.some((p) => p.id === port) ? mood.findings : [{ check: 'cable', state: 'problem', text: 'No board was found. Plug it in with a USB cable that can carry data.' }]),
    runPython: python,
    savePython: python,
    async stopPython() {
      hear({ type: 'serial', text: 'KeyboardInterrupt: \r\n>>> ' });
      hear({ type: 'python-ended', issues: [] });
      return { ok: true };
    },
    firmware: async () => FIRMWARE,
    async installFirmware(id, port) {
      const wanted = FIRMWARE.find((f) => f.id === id);
      if (!wanted || !mood.ports.some((p) => p.id === port && (p.drive === true) === (wanted.by === 'drive'))) return { ok: false, text: 'The board is no longer there.' };
      if (!mood.online) return { ok: false, text: OFFLINE };
      if (!(await work('Downloading MicroPython…', 4)) || !(await work('Writing MicroPython to the board. Do not unplug it.', 4))) return { ok: false, text: 'Stopped.' };
      return { ok: true };
    },
    async openSerial(port, baud) {
      if (!mood.ports.some((p) => p.id === port)) return { ok: false, text: 'The board is no longer plugged in.' };
      if (serial) clearInterval(serial.timer);
      hear({ type: 'serial', text: `Real board at ${baud} baud\r\n` });
      let n = 0;
      serial = { timer: setInterval(() => hear({ type: 'serial', text: `${uploaded ? 'count' : 'idle'} ${++n}\r\n` }), 400) };
      return { ok: true };
    },
    async writeSerial(text) {
      if (serial) hear({ type: 'serial', text: `You sent: ${text}` });
    },
    async closeSerial() {
      if (serial) clearInterval(serial.timer);
      serial = null;
    },
    listen(on) {
      hear = on;
    },
  };
}
