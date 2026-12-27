// The test questions were written before the code that answers them, with every expected number worked out by
// plain arithmetic of its own. Each one says what must be answered, or that Anu must say it does not know.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOARDS } from '@anu/boards';
import { PARTS } from '@anu/parts';
import { ask, GUIDE_COMMANDS, MAX_QUESTION, starters, type Action, type Answer, type Known } from '../src/index.ts';
import { ALIASES } from '../src/parts.ts';
import { LED_VOLTS } from '../src/sums.ts';
import { USUAL } from '../src/usual-boards.ts';
import { COMMANDS, CONTEXTS, TESTINO } from './known.ts';

interface Question {
  readonly group: string;
  readonly q: string;
  readonly status: string;
  readonly in?: string;
  readonly topic?: string;
  readonly values?: Readonly<Record<string, number>>;
  readonly texts?: Readonly<Record<string, string>>;
  readonly says?: readonly string[];
  readonly lacks?: readonly string[];
  readonly pins?: readonly string[];
  readonly acts?: readonly string[];
  readonly sources?: readonly string[];
  readonly related?: readonly string[];
}
const load = (file: string): readonly Question[] => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8')) as readonly Question[];
/** Written before the code. */
const FIRST = load('./questions.json');
/** Added later, one for each mistake that was found by hand. */
const LATER = load('./later.json');
const QUESTIONS = [...FIRST, ...LATER];

const said = (a: Answer): string => [a.title, a.text, ...a.steps, ...a.values.flatMap((v) => [v.name, v.text]), ...a.actions.map((x) => x.label), ...a.related].join('\n');
const act = (a: Action): string => (a.do === 'show' ? `show:${a.parts.join('+')}` : a.do === 'place' ? `place:${a.type}` : a.do === 'example' ? `example:${a.id}` : `go:${a.screen}`);
const knownOf = (q: Question): Known => CONTEXTS[q.in ?? 'plain']!;

/** Every way a question's answer differs from what was expected. Empty: it passed. */
function wrong(q: Question): string[] {
  const a = ask(q.q, knownOf(q));
  const out: string[] = [];
  const all = said(a).toLowerCase();
  if (a.status !== q.status) out.push(`status ${a.status}, expected ${q.status}`);
  if (q.topic !== undefined && a.topic !== q.topic) out.push(`topic ${a.topic}, expected ${q.topic}`);
  for (const [id, expected] of Object.entries(q.values ?? {})) {
    const got = a.values.find((v) => v.id === id)?.number;
    if (got === undefined) out.push(`no value ${id}`);
    else if (Math.abs(got - expected) > 1e-6 * Math.max(1e-12, Math.abs(expected))) out.push(`${id} is ${got}, expected ${expected}`);
  }
  for (const [id, expected] of Object.entries(q.texts ?? {})) {
    const got = a.values.find((v) => v.id === id)?.text;
    if (got === undefined || !got.toLowerCase().includes(expected.toLowerCase())) out.push(`${id} reads “${got}”, expected “${expected}”`);
  }
  for (const text of q.says ?? []) if (!all.includes(text.toLowerCase())) out.push(`does not say “${text}”`);
  for (const text of q.lacks ?? []) if (all.includes(text.toLowerCase())) out.push(`says “${text}”`);
  if (q.pins) {
    const got = a.values.filter((v) => v.id.startsWith('pin-')).map((v) => v.id.slice(4));
    if (got.join() !== q.pins.join()) out.push(`pins ${got.join()}, expected ${q.pins.join()}`);
  }
  const acts = a.actions.map(act);
  for (const expected of q.acts ?? []) if (!acts.includes(expected)) out.push(`no action ${expected} (has ${acts.join()})`);
  for (const expected of q.sources ?? []) if (!a.sources.some((s) => s.title.toLowerCase().includes(expected.toLowerCase()))) out.push(`no source “${expected}”`);
  for (const expected of q.related ?? []) if (!a.related.some((r) => r.toLowerCase().includes(expected.toLowerCase()))) out.push(`no related “${expected}”`);
  return out;
}

describe('the test questions', () => {
  it('are at least 120, with every kind of trap among them', () => {
    expect(FIRST.length).toBeGreaterThanOrEqual(120);
    expect(QUESTIONS.filter((q) => q.status === 'unknown').length).toBeGreaterThanOrEqual(15);
    expect(QUESTIONS.filter((q) => q.status === 'cannot').length).toBeGreaterThanOrEqual(15);
    for (const q of QUESTIONS) expect(CONTEXTS[q.in ?? 'plain'], q.q).toBeDefined();
  });

  it.each(QUESTIONS.map((q) => [`${q.group}: ${q.q}${q.in ? ` [${q.in}]` : ''}`, q] as const))('%s', (_name, q) => {
    expect(wrong(q)).toEqual([]);
  });
});

describe('every answer', () => {
  const answers = QUESTIONS.map((q) => ({ q, a: ask(q.q, knownOf(q)) }));

  it('names its sources, and says plainly when it has no data', () => {
    for (const { q, a } of answers) {
      expect(a.text.length, q.q).toBeGreaterThan(0);
      expect(a.title.length, q.q).toBeGreaterThan(0);
      if (a.status === 'answer') expect(a.sources.length, q.q).toBeGreaterThan(0);
      if (a.status === 'unknown') {
        expect(a.text.startsWith("I don't have data on this"), q.q).toBe(true);
        expect(a.values, q.q).toEqual([]);
        expect(a.related.length, q.q).toBeGreaterThan(0);
      }
    }
  });

  it('has no broken text or number in it', () => {
    for (const { q, a } of answers) {
      const all = `${said(a)}\n${a.sources.map((s) => `${s.for} ${s.title}`).join('\n')}`;
      for (const bad of ['undefined', 'NaN', 'Infinity', '[object', 'null']) expect(all.includes(bad), `${q.q}: ${bad}`).toBe(false);
      // "Has no an interrupt", "has 1 pins", and the same name three times in a row.
      for (const bad of [/\bno an? /i, /\b(1|one) (pins|parts|wires|warnings|facts)\b/i, / {2}/, /\b(\w+), \1 and \1\b/]) expect(bad.test(said(a)), `${q.q}: ${bad}`).toBe(false);
      for (const v of a.values) if (v.number !== undefined) expect(Number.isFinite(v.number), `${q.q}: ${v.id}`).toBe(true);
      expect(new Set(a.values.map((v) => v.id)).size, `${q.q}: value ids`).toBe(a.values.length);
    }
  });

  // Hundreds of questions, so on a busy computer it takes more than the usual 5 s.
  it('offers only questions that it can answer itself', { timeout: 60_000 }, () => {
    for (const { q, a } of answers) for (const related of a.related) expect(ask(related, knownOf(q)).status, `${q.q} → ${related}`).not.toBe('unknown');
  });

  it('is the same when asked again, and changes nothing it was given', () => {
    const known = CONTEXTS['led']!;
    const before = JSON.stringify([...known.circuit!.parts]);
    const first = ask('what is the current through R1', known);
    expect(ask('what is the current through R1', known)).toEqual(first);
    expect(JSON.stringify([...known.circuit!.parts])).toBe(before);
  });
});

describe('the questions to click', () => {
  it.each(Object.keys(CONTEXTS))('are all answered with %s', (name) => {
    const known = CONTEXTS[name]!;
    const list = starters(known);
    expect(list.length).toBeGreaterThanOrEqual(8);
    // "What is wrong" and "the compiler error" need a circuit and a build: they are understood, and say so.
    for (const q of list) expect(ask(q, known).status, q).not.toBe('unknown');
  });

  it('work without any board, part, command or example', () => {
    const empty: Known = { parts: [], boards: [] };
    for (const q of starters(empty)) expect(ask(q, empty).status, q).not.toBe('unknown');
    expect(ask('what is a resistor', empty).status).toBe('unknown');
    expect(ask('which pins have pwm', empty).status).toBe('cannot');
    expect(ask('how do I draw a wire', empty).status).toBe('answer');
  });
});

describe('a question that could do harm', () => {
  it('is refused when it is too long, before it is read', () => {
    const long = 'what is the current through 220 ohm at 5 V '.repeat(40);
    const a = ask(long, CONTEXTS['plain']!);
    expect(a.status).toBe('cannot');
    expect(a.text).toContain('shorter');
    expect(ask('a'.repeat(MAX_QUESTION + 1), CONTEXTS['plain']!).status).toBe('cannot');
  });

  it('is answered quickly, whatever is in it', () => {
    const nasty = ['a'.repeat(MAX_QUESTION), '1'.repeat(MAX_QUESTION), '('.repeat(MAX_QUESTION), 'k'.repeat(150) + ' ' + '9'.repeat(149), '1e'.repeat(150), ' '.repeat(MAX_QUESTION), 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!'.repeat(9), '\u0000\uFFFF💥'.repeat(60), '4k7 '.repeat(75), 'led '.repeat(75), 'pin '.repeat(75)];
    const start = performance.now();
    for (const text of nasty) for (const known of Object.values(CONTEXTS)) expect(['answer', 'cannot', 'unknown']).toContain(ask(text, known).status);
    // Far more than it needs: each one takes well under a millisecond.
    expect(performance.now() - start).toBeLessThan(2000);
  });

  it('is never run, and never becomes part of a page', () => {
    for (const text of ['<img src=x onerror=alert(1)>', '${process.exit(1)}', '__proto__', 'constructor', 'toString', 'hasOwnProperty 5v 1k', "'; DROP TABLE parts; --"]) {
      const a = ask(text, CONTEXTS['led']!);
      expect(a.status, text).toBe('unknown');
    }
  });

  it('gives a hint and no answer for an empty one', () => {
    for (const text of ['', '   ', '?', '!!!']) expect(ask(text, CONTEXTS['plain']!).status, text).toBe('cannot');
  });
});

describe('the data behind the answers', () => {
  it('has the same LED voltages as the simulator', () => {
    const engine = readFileSync(new URL('../../sim/vendor/bredbord/engine/parts.ts', import.meta.url), 'utf8');
    const line = engine.split('\n').find((l) => l.includes('LED_VF') && l.includes('{'));
    expect(line).toBeDefined();
    for (const [colour, volts] of Object.entries(LED_VOLTS)) expect(line, colour).toContain(`${colour}: ${volts === 2 ? '2.0' : volts}`);
    const led = PARTS.find((p) => p.type === 'led')!;
    const colours = led.props.flatMap((p) => (p.kind === 'choice' && p.key === 'colour' ? p.options.map((o) => String(o.value)) : []));
    expect(Object.keys(LED_VOLTS).sort()).toEqual([...colours].sort());
  });

  it('has the same highest input voltage for the 7805 as the simulator warns at', () => {
    const warnings = readFileSync(new URL('../../sim/src/warnings.ts', import.meta.url), 'utf8');
    const most = /'7805':\s*\[\{[^}]*\bmost:\s*(\d+)/.exec(warnings)?.[1];
    expect(most).toBeDefined();
    const limits = PARTS.find((p) => p.type === '7805')?.facts?.filter((f) => f.group === 'limits' && /input/.test(f.name));
    expect(limits?.map((f) => f.value)).toEqual([`${most} V`]);
  });

  it('names only parts that exist', () => {
    const types = new Set(PARTS.map((p) => p.type));
    for (const [word, list] of Object.entries(ALIASES)) for (const type of list) expect(types.has(type), word).toBe(true);
  });

  it('uses only commands of the window in its guides', () => {
    const ids = new Set(COMMANDS.map((c) => c.id));
    expect(GUIDE_COMMANDS.length).toBeGreaterThan(10);
    for (const id of GUIDE_COMMANDS) expect(ids.has(id), id).toBe(true);
  });
});

describe('the real boards', () => {
  const known: Known = { parts: PARTS, boards: BOARDS };

  it('has a board for every short name, and each of the other models is no word of that board', () => {
    for (const [name, { id, others }] of Object.entries(USUAL)) {
      const board = BOARDS.find((b) => b.id === id);
      expect(board, name).toBeDefined();
      expect(board!.name.toLowerCase().split(/[ -]/), name).toContain(name);
      for (const other of others) expect(board!.name.toLowerCase().split(/[ -]/), other).not.toContain(other);
    }
  });
  const pins = (a: Answer): string[] => a.values.filter((v) => v.id.startsWith('pin-')).map((v) => v.id.slice(4));

  it('are answered from their own data when there is any', () => {
    if (!BOARDS.length) return;
    for (const board of BOARDS) {
      const name = board.name.includes(' (') ? board.name.slice(0, board.name.indexOf(' (')) : board.name;
      const a = ask(`pins of the ${name}`, known);
      expect(a.status, name).toBe('answer');
      expect(pins(a), name).toEqual(board.pins.map((p) => p.id));
      expect(a.sources.every((s) => board.sources.includes(s)), name).toBe(true);
    }
  });

  it('finds the PWM, I2C and interrupt pins of the Arduino Uno', () => {
    const uno = BOARDS.find((b) => b.id === 'uno');
    if (!uno) return;
    // Arduino's own pin table: PWM on 3, 5, 6, 9, 10 and 11, interrupts on 2 and 3, I2C on A4 and A5 (also brought out as SDA and SCL).
    expect(pins(ask('which pins of the arduino uno have pwm', known))).toEqual(['d3', 'd5', 'd6', 'd9', 'd10', 'd11']);
    expect(pins(ask('interrupt pins of the uno', known))).toEqual(['d2', 'd3']);
    expect(pins(ask('i2c pins of the uno', known))).toEqual(['a4', 'a5', 'sda', 'scl']);
    expect(pins(ask('analog input pins of the uno', known))).toEqual(['a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'sda', 'scl']);
    expect(ask('does pin 13 of the uno have pwm', known).text.startsWith('No.')).toBe(true);
    expect(ask('can pin 9 of the uno do pwm', known).text.startsWith('Yes.')).toBe(true);
    expect(pins(ask('pin 13 of the uno', known))).toEqual(['d13']);
  });

  it('gives the limit for normal use before the one that does damage, and never VIN for a pin', () => {
    if (!BOARDS.some((b) => b.id === 'uno') || !BOARDS.some((b) => b.id === 'nano')) return;
    // The data: 20 mA for one pin in normal use, 40 mA is where the chip is damaged, 200 mA for all pins together.
    for (const q of ['max current of an uno r3 pin', 'max current uno r3', 'uno r3 pin current limit', 'nano max current per pin']) {
      const text = ask(q, known).text;
      const at = ['20 mA', '40 mA', '200 mA'].map((t) => text.indexOf(t));
      expect(at.every((i) => i >= 0), q).toBe(true);
      expect(at[0]! < at[1]! && at[1]! < at[2]!, q).toBe(true);
    }
    for (const q of ['uno r3 max voltage on a pin', 'max voltage uno r3 pin', 'uno r3 pin voltage limit', 'nano max voltage on a pin']) {
      const text = ask(q, known).text;
      expect(text, q).toContain('0 to 5 V only');
      for (const bad of ['VIN', '12 V']) expect(text.includes(bad), `${q}: ${bad}`).toBe(false);
    }
  });

  it('never calls what an ESP32 pin usually drives its limit', () => {
    const esp = BOARDS.find((b) => b.id === 'esp32-devkit-v1');
    if (!esp) return;
    // Espressif gives no limit for one pin, so no answer about a pin that drives something may say "up to" a current.
    for (const pin of esp.pins.filter((p) => p.amps !== null && p.amps > 0)) {
      for (const q of [`esp32 ${pin.name}`, `max current of esp32 ${pin.name}`]) {
        const a = ask(q, known);
        expect(pins(a), q).toEqual([pin.id]);
        expect(/up to [\d.]+ mA|The most/.test(said(a)), q).toBe(false);
        expect(said(a), q).toContain('no hard limit');
      }
    }
  });

  it('does not say a board has no such pin when its data is only silent', () => {
    const silent: Known = { parts: [], boards: [TESTINO] };
    const a = ask('serial pins of the testino', silent);
    expect(a.status).toBe('cannot');
    expect(a.text).toContain('does not prove');
  });
});
